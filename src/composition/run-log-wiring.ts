import type { LiveReplay } from '../replay/application/replay-runner.ts';
import type { ReplayProgress } from '../replay/domain/replay-progress.ts';
import type {
  FinishedRun,
  RunFolder,
  RunLogService,
} from '../replay-run-log/application/run-log-service.ts';
import type { RunOutcome } from '../replay-run-log/domain/run-log.ts';
import type { Recording } from '../shared/domain/recording.ts';
import type { ReplayTiming } from '../shared/domain/replay-timing.ts';
import type { InputValues } from '../shared/domain/recording-inputs.ts';

export interface RunLogContext {
  readonly runLog: RunLogService;
  readonly folder: RunFolder;
  readonly recording: Recording;
  readonly timing: ReplayTiming;
  /** The run's input values: listed masked and redacted from the log. */
  readonly inputs?: InputValues;
}

const SAVE_FAILED_WARNING = 'The run log could not be saved.';
const NOT_LOGGED_WARNING =
  'This run will not be logged: its folder could not be created.';

function outcomeOf(status: ReplayProgress['status']): RunOutcome {
  if (status === 'succeeded' || status === 'cancelled') return status;
  return 'failed';
}

/** The replay feature's snapshot, as the run-log feature wants it. */
export function toFinishedRun(
  progress: ReplayProgress,
  run: Pick<RunLogContext, 'recording' | 'timing' | 'inputs'>,
): FinishedRun {
  return {
    recording: run.recording,
    timing: run.timing.kind,
    ...(run.inputs === undefined ? {} : { inputs: run.inputs }),
    outcome: outcomeOf(progress.status),
    exitCode: progress.exitCode,
    errorMessage: progress.errorMessage,
    errorStepIndex: progress.errorStepIndex,
    notFound: progress.notFound,
    steps: progress.steps,
    block: progress.block,
    results: progress.results,
    navigations: progress.navigations,
    requests: progress.requests,
    evidence: progress.evidence,
    warnings: progress.warnings,
    stderrTail: progress.stderrTail,
  };
}

/** Claims the folder right before the spawn; `null` when there is none. */
export async function reserveRunFolder(
  runLog: RunLogService | undefined,
  slug: string,
): Promise<RunFolder | null> {
  return runLog === undefined ? null : runLog.reserveRun(slug);
}

/** What to tell the user when a log was wanted and no folder could be made. */
export function missingFolderWarnings(
  runLog: RunLogService | undefined,
  folder: RunFolder | null,
): readonly string[] {
  return runLog !== undefined && folder === null ? [NOT_LOGGED_WARNING] : [];
}

async function writeLog(
  context: RunLogContext,
  progress: ReplayProgress,
): Promise<ReplayProgress> {
  try {
    const finished = toFinishedRun(progress, context);
    const { warning } = await context.runLog.recordRun(
      context.folder,
      finished,
    );
    if (warning === null) return progress;
    return { ...progress, warnings: [...progress.warnings, warning] };
  } catch {
    // The service never throws; a rejection still must not go unnoticed.
    return {
      ...progress,
      warnings: [...progress.warnings, SAVE_FAILED_WARNING],
    };
  }
}

/**
 * Wraps a replay so its log is written before anyone learns it ended. The
 * final snapshot reaches callers only through `finished`, after `run.json`
 * exists: a running replay screen offers no rename or delete, so nothing can
 * move the folder while it is written.
 */
export function withRunLog(
  live: LiveReplay,
  context: RunLogContext,
): LiveReplay {
  const finished = live.finished.then((progress) =>
    writeLog(context, progress),
  );
  return {
    isSpawned: live.isSpawned,
    snapshot: () => live.snapshot(),
    subscribe: (listener) =>
      live.subscribe((progress) => {
        if (progress.status === 'running') listener(progress);
      }),
    // Callers quit right after cancel: the log must exist by then.
    cancel: async () => {
      await live.cancel();
      await finished;
    },
    resume: () => live.resume(),
    answerDialog: (reply) => {
      live.answerDialog(reply);
    },
    finished,
  };
}
