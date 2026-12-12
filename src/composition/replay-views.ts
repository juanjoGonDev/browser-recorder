import type { LiveReplay } from '../replay/application/replay-runner.ts';
import type { ReplayProgress } from '../replay/domain/replay-progress.ts';
import type { IdentifiedDialog } from '../shared/domain/recording-event.ts';
import type { LiveReplayView, ReplayView } from '../tui/domain/app-views.ts';

export function toDialogView(
  dialog: IdentifiedDialog | null,
): IdentifiedDialog | null {
  if (dialog === null) return null;
  const { id, dialogType, message, defaultValue } = dialog;
  return { id, dialogType, message, defaultValue };
}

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
    pendingDialog: toDialogView(progress.pendingDialog),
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
    answerDialog: (reply) => {
      replay.answerDialog(reply);
    },
    finished: replay.finished.then((progress) =>
      toReplayView(progress, runDirectory),
    ),
  };
}
