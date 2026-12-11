import { createHash } from 'node:crypto';
import { basename } from 'node:path';

import { findRecording } from '../cli/domain/find-recording.ts';
import type {
  InspectRequest,
  PageInspection,
} from '../mcp-server/application/ports/page-inspection.ts';
import type {
  RecorderTools,
  RecordingDescription,
  RecordingListing,
  ReplayRequest,
  RunSummary,
} from '../mcp-server/application/ports/recorder-tools.ts';
import {
  viewRecording,
  type RecordingView,
} from '../mcp-server/domain/recording-view.ts';
import type { ProcessSpawner } from '../replay/application/ports/process-spawner.ts';
import type { ReplayProgress } from '../replay/domain/replay-progress.ts';
import type {
  LatestRun,
  RunLogService,
} from '../replay-run-log/application/run-log-service.ts';
import { buildRunLog } from '../replay-run-log/domain/build-run-log.ts';
import {
  summarizeRunLog,
  type RunLogSummary,
} from '../replay-run-log/domain/summarize-run-log.ts';
import { generateScript } from '../script-generation/domain/generate-script.ts';
import type { LibraryService } from '../script-library/application/library-service.ts';
import type { Recording } from '../shared/domain/recording.ts';
import { flattenSteps } from '../shared/domain/recording-event.ts';
import type { ResolvedInputs } from '../shared/domain/recording-inputs.ts';
import { resolveInputs } from '../shared/domain/resolve-inputs.ts';
import {
  RECORDED_TIMING,
  humanTiming,
} from '../shared/domain/replay-timing.ts';
import type { InspectLaunch } from './inspect-launch.ts';
import type { LaunchedReplay, ReplayLaunchOptions } from './launch-replay.ts';
import { describeRecording } from './mcp-describe.ts';
import { inspectionOutcome } from './mcp-inspect.ts';
import { toFinishedRun } from './run-log-wiring.ts';

export interface McpRecorderToolsDeps {
  readonly library: Pick<LibraryService, 'list' | 'load'>;
  /**
   * The launch path the TUI and the command line share. Once `signal` is
   * aborted it must not start a browser.
   */
  readonly launch: (
    slug: string,
    options: ReplayLaunchOptions,
    signal: AbortSignal,
  ) => Promise<LaunchedReplay>;
  /**
   * Starts a script that stops before a step, headless and without a run
   * folder. Once `signal` is aborted it must not start a browser.
   */
  readonly inspect: (
    run: InspectLaunch,
    signal: AbortSignal,
  ) => Promise<LaunchedReplay>;
  readonly runLog: Pick<RunLogService, 'latestRun'> | undefined;
  /** `BROWSER_RECORDER_HEADLESS=1`: tests never open a window. */
  readonly isHeadlessForced: boolean;
  readonly now: () => Date;
  /** The day relative dates are read on, as a replay reads it. */
  readonly today: () => string;
}

const CANCELLED_BEFORE_START =
  'The call was cancelled before the replay started.';

const REVISION_LENGTH = 16;

/**
 * The first 16 hex characters of the SHA-256 of the recording as parsed: the
 * content an edit made from this view is checked against.
 */
function revisionOf(recording: Recording): string {
  return createHash('sha256')
    .update(JSON.stringify(recording))
    .digest('hex')
    .slice(0, REVISION_LENGTH);
}

/** A parser error quotes the file it failed on, which holds typed values. */
function readableError(slug: string, error: unknown): Error {
  if (error instanceof SyntaxError) {
    return new Error(`The recording "${slug}" could not be read.`);
  }
  return error instanceof Error ? error : new Error(String(error));
}

function listingOf(
  listing: Awaited<ReturnType<LibraryService['list']>>[number],
): RecordingListing {
  if (listing.kind === 'invalid') {
    const { slug } = listing;
    return {
      slug,
      name: null,
      isReadable: false,
      stepCount: null,
      createdAt: null,
    };
  }
  const { slug, name, stepCount, createdAt } = listing.summary;
  return { slug, name, isReadable: true, stepCount, createdAt };
}

function toRunSummary(
  summary: RunLogSummary,
  folder: {
    readonly runFolder: string | null;
    readonly warnings: readonly string[];
  },
): RunSummary {
  const { runFolder } = folder;
  return {
    runId: runFolder === null ? null : basename(runFolder),
    slug: summary.slug,
    name: summary.name,
    outcome: summary.outcome,
    startedAt: summary.startedAt,
    durationMs: summary.durationMs,
    warnings: [...folder.warnings, ...summary.warnings],
    errorMessage: summary.errorMessage,
    failedStep: summary.failedStep,
    isBlocked: summary.isBlocked,
    runFolder,
    inputs: summary.inputs ?? {},
    steps: summary.steps,
    skippedSteps: summary.skippedSteps,
    notFound: summary.notFound,
  };
}

/**
 * A spawner for one call: once the call is aborted it starts nothing. The
 * launch then fails before the browser and deletes the profile copy.
 */
export function abortableSpawner(
  spawner: ProcessSpawner,
  signal: AbortSignal,
): ProcessSpawner {
  return {
    spawn: (request) => {
      if (signal.aborted) throw new Error(CANCELLED_BEFORE_START);
      return spawner.spawn(request);
    },
  };
}

export function createMcpRecorderTools(
  deps: McpRecorderToolsDeps,
): RecorderTools {
  return new LibraryRecorderTools(deps);
}

class LibraryRecorderTools implements RecorderTools {
  private readonly deps: McpRecorderToolsDeps;

  constructor(deps: McpRecorderToolsDeps) {
    this.deps = deps;
  }

  async listRecordings(): Promise<readonly RecordingListing[]> {
    return (await this.deps.library.list()).map(listingOf);
  }

  async findRecording(query: string) {
    return findRecording(await this.listRecordings(), query);
  }

  async describeRecording(slug: string): Promise<RecordingDescription> {
    return describeRecording(await this.loadReadable(slug));
  }

  async viewRecording(slug: string): Promise<RecordingView> {
    const recording = await this.loadReadable(slug);
    const result = viewRecording(recording, revisionOf(recording));
    if (result.kind === 'too-large') {
      throw new Error(`The recording "${slug}" is too large to edit over MCP.`);
    }
    return result.view;
  }

  private loadReadable(slug: string): Promise<Recording> {
    return this.deps.library.load(slug).catch((error: unknown) => {
      throw readableError(slug, error);
    });
  }

  async replay(slug: string, request: ReplayRequest): Promise<RunSummary> {
    const timing = request.timing === 'human' ? humanTiming() : RECORDED_TIMING;
    const startedAt = this.deps.now();
    const isHeadless = request.isHeadless || this.deps.isHeadlessForced;
    if (request.signal.aborted) throw new Error(CANCELLED_BEFORE_START);
    const recording = await this.loadReadable(slug);
    const inputs = this.resolveInputs(recording, request.inputs);
    const launched = await this.deps
      .launch(
        slug,
        { timing, isHeadless, ...(inputs === null ? {} : { inputs }) },
        request.signal,
      )
      .catch((error: unknown) => {
        throw readableError(slug, error);
      });
    const progress = await settled(launched, request.signal);
    const log = buildRunLog({
      ...toFinishedRun(progress, {
        recording: launched.recording,
        timing,
        ...(inputs === null ? {} : { inputs: inputs.values }),
      }),
      startedAt,
      durationMs: this.deps.now().getTime() - startedAt.getTime(),
    });
    return this.summaryOf(log, launched);
  }

  /**
   * A tool call cannot prompt: what the client sent, its defaults and today
   * must make every input valid, or no browser starts. `null` when the
   * recording declares none and none was sent.
   */
  private resolveInputs(
    recording: Recording,
    supplied: Readonly<Record<string, unknown>>,
  ): ResolvedInputs | null {
    const declarations = recording.inputs ?? [];
    if (declarations.length === 0 && Object.keys(supplied).length === 0) {
      return null;
    }
    const today = this.deps.today();
    const resolution = resolveInputs(declarations, supplied, today);
    if (resolution.kind === 'resolved') {
      return { values: resolution.values, today };
    }
    throw new Error(resolution.issues.map((issue) => issue.message).join('\n'));
  }

  async inspectPage(
    slug: string,
    request: InspectRequest,
  ): Promise<PageInspection> {
    if (request.signal.aborted) throw new Error(CANCELLED_BEFORE_START);
    const recording = await this.loadReadable(slug);
    const { stopBefore, scope, signal } = request;
    const steps = flattenSteps(recording.events).length;
    if (stopBefore >= steps) {
      throw new Error(
        `The recording "${slug}" has ${String(steps)} steps, counted from 0: step ${String(stopBefore)} does not exist.`,
      );
    }
    const inputs = this.resolveInputs(recording, request.inputs);
    const target =
      scope === null
        ? null
        : { locator: scope, nth: null, framePath: [], description: '' };
    const script = generateScript(recording, { stopBefore, scope: target });
    const timing = request.timing === 'human' ? humanTiming() : RECORDED_TIMING;
    const options = {
      timing,
      isHeadless: true,
      ...(inputs === null ? {} : { inputs }),
    };
    const launched = await this.deps
      .inspect({ slug, recording, script, options }, signal)
      .catch((error: unknown) => {
        throw readableError(slug, error);
      });
    const progress = await settled(launched, signal);
    const values = inputs?.values ?? {};
    return inspectionOutcome(progress, {
      recording,
      inputs: values,
      stopBefore,
    });
  }

  async lastRun(slug: string): Promise<RunSummary | null> {
    const latest: LatestRun | null =
      (await this.deps.runLog?.latestRun(slug)) ?? null;
    if (latest === null) return null;
    return toRunSummary(latest.summary, {
      runFolder: latest.path,
      warnings: [],
    });
  }

  private summaryOf(log: unknown, launched: LaunchedReplay): RunSummary {
    const summary = summarizeRunLog(log);
    // A log just built always reads back; this guards the type, not a case.
    if (summary === null) throw new Error('The run could not be summarized.');
    return toRunSummary(summary, {
      runFolder: launched.runDirectory,
      warnings: launched.warnings,
    });
  }
}

/**
 * Waits for the replay to end and for its profile copy to be deleted. An
 * aborted call cancels it, also when it was aborted while launching.
 */
async function settled(
  launched: LaunchedReplay,
  signal: AbortSignal,
): Promise<ReplayProgress> {
  const cancel = (): void => {
    void launched.live.cancel().catch(() => undefined);
  };
  if (signal.aborted) cancel();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const progress = await launched.live.finished;
    await launched.released;
    return progress;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}
