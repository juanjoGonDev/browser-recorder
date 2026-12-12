import type { LiveReplay } from '../replay/application/replay-runner.ts';
import type { ReplayProgress } from '../replay/domain/replay-progress.ts';
import type { LiveReplayView, ReplayView } from '../tui/domain/app-views.ts';

/** What the TUI shows of a replay snapshot: status, per-step drift, error. */
export function toReplayView(
  progress: ReplayProgress,
  runDirectory: string | null,
): ReplayView {
  return {
    status: progress.status,
    steps: progress.steps.map(
      ({ index, status, driftMs, iteration, pick }) => ({
        index,
        status,
        driftMs,
        iteration,
        pick,
      }),
    ),
    errorMessage: progress.errorMessage,
    notFound: progress.notFound,
    warnings: progress.warnings,
    runDirectory,
    pendingDialog:
      progress.pendingDialog === null
        ? null
        : {
            dialogType: progress.pendingDialog.dialogType,
            message: progress.pendingDialog.message,
            defaultValue: progress.pendingDialog.defaultValue,
          },
  };
}

export function toLiveReplayView(
  replay: LiveReplay,
  warnings: readonly string[],
  runDirectory: string | null,
): LiveReplayView {
  return {
    warnings,
    subscribe: (listener) =>
      replay.subscribe((progress) => {
        listener(toReplayView(progress, runDirectory));
      }),
    cancel: () => replay.cancel(),
    answerDialog: (response) => {
      replay.answerDialog(response);
    },
    finished: replay.finished.then((progress) =>
      toReplayView(progress, runDirectory),
    ),
  };
}
