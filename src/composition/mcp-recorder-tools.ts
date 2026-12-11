import { basename } from 'node:path';

import { findRecording } from '../cli/domain/find-recording.ts';
import type {
  RecorderTools,
  RecordingDescription,
  RecordingListing,
  ReplayRequest,
  RunSummary,
} from '../mcp-server/application/ports/recorder-tools.ts';
import type { ProcessSpawner } from '../replay/application/ports/process-spawner.ts';
import type { ReplayProgress } from '../replay/domain/replay-progress.ts';
import type {
  LatestRun,
  RunLogService,
} from '../replay-run-log/application/run-log-service.ts';
import { buildRunLog } from '../replay-run-log/domain/build-run-log.ts';
import type { RunLogInput } from '../replay-run-log/domain/run-log.ts';
import {
  summarizeRunLog,
  type RunLogSummary,
} from '../replay-run-log/domain/summarize-run-log.ts';
import type { LibraryService } from '../script-library/application/library-service.ts';
import type { Recording } from '../shared/domain/recording.ts';
import { flattenSteps } from '../shared/domain/recording-event.ts';
import { resolveInputs } from '../shared/domain/resolve-inputs.ts';
import { reduceUrl } from '../shared/domain/reduce-url.ts';
import {
  RECORDED_TIMING,
  humanTiming,
} from '../shared/domain/replay-timing.ts';
import type { LaunchedReplay, ReplayLaunchOptions } from './launch-replay.ts';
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
  readonly runLog: Pick<RunLogService, 'latestRun'> | undefined;
  /** `BROWSER_RECORDER_HEADLESS=1`: tests never open a window. */
  readonly isHeadlessForced: boolean;
  readonly now: () => Date;
  /** The day relative dates are read on, as a replay reads it. */
  readonly today: () => string;
}

/** A model reads the description: past this it is noise, not context. */
const MAX_DESCRIBED_STEPS = 500;
const EPOCH = new Date(0);
const NO_ENTRIES = { entries: [], droppedCount: 0 } as const;
const CANCELLED_BEFORE_START =
  'The call was cancelled before the replay started.';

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

/** The steps as a run log would show them, so they are redacted the same way. */
function describe(recording: Recording): RecordingDescription {
  const steps = flattenSteps(recording.events);
  const shown = steps.slice(0, MAX_DESCRIBED_STEPS);
  const log = buildRunLog(
    logInput(recording, {
      steps: shown.map((_, index) => ({
        index,
        status: 'pending',
        elapsedMs: null,
        driftMs: null,
      })),
    }),
  );
  const { slug, name, startUrl } = recording;
  return {
    slug,
    name,
    // Origin and path only: the query of the first page may carry a token.
    startUrl: startUrl === null ? null : reduceUrl(startUrl),
    stepCount: steps.length,
    steps: log.steps.map(({ index, kind, target }) => ({
      index,
      kind,
      target,
    })),
    isTruncated: steps.length > shown.length,
  };
}

function logInput(
  recording: Recording,
  run: Partial<RunLogInput>,
): RunLogInput {
  return {
    recording,
    timing: 'recorded',
    startedAt: EPOCH,
    durationMs: 0,
    outcome: 'succeeded',
    exitCode: 0,
    errorMessage: null,
    errorStepIndex: null,
    steps: [],
    block: null,
    navigations: NO_ENTRIES,
    requests: NO_ENTRIES,
    evidence: [],
    warnings: [],
    stderrTail: [],
    ...run,
  };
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
    const recording = await this.deps.library
      .load(slug)
      .catch((error: unknown) => {
        throw readableError(slug, error);
      });
    return describe(recording);
  }

  async replay(slug: string, request: ReplayRequest): Promise<RunSummary> {
    const timing = request.timing === 'human' ? humanTiming() : RECORDED_TIMING;
    const startedAt = this.deps.now();
    const isHeadless = request.isHeadless || this.deps.isHeadlessForced;
    if (request.signal.aborted) throw new Error(CANCELLED_BEFORE_START);
    await this.requireInputs(slug);
    const launched = await this.deps
      .launch(slug, { timing, isHeadless }, request.signal)
      .catch((error: unknown) => {
        throw readableError(slug, error);
      });
    const progress = await settled(launched, request.signal);
    const log = buildRunLog({
      ...toFinishedRun(progress, { recording: launched.recording, timing }),
      startedAt,
      durationMs: this.deps.now().getTime() - startedAt.getTime(),
    });
    return this.summaryOf(log, launched, progress.notFound != null);
  }

  /** A tool call cannot prompt: a required input nobody gave stops here. */
  private async requireInputs(slug: string): Promise<void> {
    const recording = await this.deps.library
      .load(slug)
      .catch((error: unknown) => {
        throw readableError(slug, error);
      });
    const resolution = resolveInputs(
      recording.inputs ?? [],
      {},
      this.deps.today(),
    );
    if (resolution.kind === 'resolved') return;
    throw new Error(resolution.issues.map((issue) => issue.message).join(' '));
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

  private summaryOf(
    log: unknown,
    launched: LaunchedReplay,
    isNotFound: boolean,
  ): RunSummary {
    const summary = summarizeRunLog(log);
    // A log just built always reads back; this guards the type, not a case.
    if (summary === null) throw new Error('The run could not be summarized.');
    // Nothing matched a pick-first or a repeat: a replay failure, not a step.
    const shown = isNotFound ? { ...summary, failedStep: null } : summary;
    return toRunSummary(shown, {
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
