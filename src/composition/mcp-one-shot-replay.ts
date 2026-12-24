import { basename } from 'node:path';

import type {
  InspectRequest,
  PageInspection,
} from '../mcp-server/application/ports/page-inspection.ts';
import type {
  RecorderTools,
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
import {
  summarizeRunLog,
  type RunLogSummary,
} from '../replay-run-log/domain/summarize-run-log.ts';
import { generateScript } from '../script-generation/domain/generate-script.ts';
import type { Recording } from '../shared/domain/recording.ts';
import { flattenSteps } from '../shared/domain/recording-event.ts';
import {
  RECORDED_TIMING,
  humanTiming,
} from '../shared/domain/replay-timing.ts';
import type { LaunchedReplay, ReplayLaunchOptions } from './launch-replay.ts';
import type { InspectLaunch } from './inspect-launch.ts';
import { inspectionOutcome } from './mcp-inspect.ts';
import { readableError } from './mcp-readable-error.ts';
import { resolveMcpReplayInputs } from './mcp-replay-inputs.ts';
import type { McpReplayGate } from './mcp-replay-gate.ts';
import { toFinishedRun } from './run-log-wiring.ts';

const CANCELLED_BEFORE_START =
  'The call was cancelled before the replay started.';
const BUSY =
  'Another replay is already running in this server process; wait for it to finish.';

export interface McpOneShotReplayDeps {
  readonly loadRecording: (slug: string) => Promise<Recording>;
  readonly launch: (
    slug: string,
    options: ReplayLaunchOptions,
    signal: AbortSignal,
  ) => Promise<LaunchedReplay>;
  readonly inspect: (
    run: InspectLaunch,
    signal: AbortSignal,
  ) => Promise<LaunchedReplay>;
  readonly runLog: Pick<RunLogService, 'latestRun'> | undefined;
  readonly isHeadlessForced: boolean;
  readonly now: () => Date;
  readonly today: () => string;
  readonly gate: McpReplayGate;
  readonly assertCanStart: () => void;
}

interface InspectionSetup {
  readonly slug: string;
  readonly recording: Recording;
  readonly request: InspectRequest;
  readonly inputs: ReturnType<typeof resolveMcpReplayInputs>;
}

export type McpOneShotReplayTools = Pick<
  RecorderTools,
  'replay' | 'inspectPage'
>;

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
    ...(summary.results === undefined ? {} : { results: summary.results }),
  };
}

export async function settled(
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

function inspectionLaunch(setup: InspectionSetup): InspectLaunch {
  const { slug, recording, request, inputs } = setup;
  const { stopBefore, scope } = request;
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
  return { slug, recording, script, options };
}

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

export function createMcpOneShotReplayTools(
  deps: McpOneShotReplayDeps,
): McpOneShotReplayTools {
  return new OneShotReplayTools(deps);
}

class OneShotReplayTools implements McpOneShotReplayTools {
  private readonly deps: McpOneShotReplayDeps;

  constructor(deps: McpOneShotReplayDeps) {
    this.deps = deps;
  }

  replay(slug: string, request: ReplayRequest): Promise<RunSummary> {
    return this.withOneShot(() => this.runReplay(slug, request));
  }

  inspectPage(slug: string, request: InspectRequest): Promise<PageInspection> {
    return this.withOneShot(() => this.runInspection(slug, request));
  }

  private async withOneShot<T>(run: () => Promise<T>): Promise<T> {
    this.deps.assertCanStart();
    if (this.deps.gate.isOneShotActive) throw new Error(BUSY);
    this.deps.gate.isOneShotActive = true;
    try {
      return await run();
    } finally {
      this.deps.gate.isOneShotActive = false;
    }
  }

  private async runReplay(
    slug: string,
    request: ReplayRequest,
  ): Promise<RunSummary> {
    const timing = request.timing === 'human' ? humanTiming() : RECORDED_TIMING;
    const startedAt = this.deps.now();
    const isHeadless = request.isHeadless || this.deps.isHeadlessForced;
    if (request.signal.aborted) throw new Error(CANCELLED_BEFORE_START);
    const recording = await this.deps.loadRecording(slug);
    const inputs = resolveMcpReplayInputs(
      recording,
      request.inputs,
      this.deps.today(),
    );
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
    const summary = summarizeRunLog(log);
    if (summary === null) throw new Error('The run could not be summarized.');
    return toRunSummary(summary, {
      runFolder: launched.runDirectory,
      warnings: launched.warnings,
    });
  }

  private async runInspection(
    slug: string,
    request: InspectRequest,
  ): Promise<PageInspection> {
    if (request.signal.aborted) throw new Error(CANCELLED_BEFORE_START);
    const recording = await this.deps.loadRecording(slug);
    const { stopBefore, signal } = request;
    const steps = flattenSteps(recording.events).length;
    if (stopBefore >= steps) {
      throw new Error(
        `The recording "${slug}" has ${String(steps)} steps, counted from 0: step ${String(stopBefore)} does not exist.`,
      );
    }
    const inputs = resolveMcpReplayInputs(
      recording,
      request.inputs,
      this.deps.today(),
    );
    const launched = await this.deps
      .inspect(inspectionLaunch({ slug, recording, request, inputs }), signal)
      .catch((error: unknown) => {
        throw readableError(slug, error);
      });
    const progress = await settled(launched, signal);
    return inspectionOutcome(progress, {
      recording,
      inputs: inputs?.values ?? {},
      stopBefore,
    });
  }
}

export async function latestRunSummary(
  runLog: Pick<RunLogService, 'latestRun'> | undefined,
  slug: string,
): Promise<RunSummary | null> {
  const latest: LatestRun | null = (await runLog?.latestRun(slug)) ?? null;
  if (latest === null) return null;
  return toRunSummary(latest.summary, { runFolder: latest.path, warnings: [] });
}
