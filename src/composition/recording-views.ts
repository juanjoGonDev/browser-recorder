import type {
  LiveRecording,
  RecordingUpdate,
} from '../recording-capture/application/recording-session.ts';
import type {
  DialogView,
  LiveRecordingView,
  RecordingUpdateView,
} from '../tui/domain/app-views.ts';

function toDialogView(
  dialog: RecordingUpdate['pendingDialog'],
): DialogView | null {
  if (dialog?.kind !== 'dialog-opened') return null;
  return {
    dialogType: dialog.dialogType,
    message: dialog.message,
    defaultValue: dialog.defaultValue,
  };
}

export function toRecordingUpdateView(
  update: RecordingUpdate,
  certificateRequests: readonly string[],
  pendingDialog = toDialogView(update.pendingDialog),
): RecordingUpdateView {
  return {
    events: update.events,
    pendingDialog,
    isClosed: update.isClosed,
    isPaused: update.isPaused,
    hasCrashedPage: update.hasCrashedPage,
    certificateRequests,
    ...(update.warnings === undefined ? {} : { warnings: update.warnings }),
  };
}

export interface RecordingViewHooks {
  /** Saves and ends the session; rejects when the final save fails. */
  readonly stop: () => Promise<void>;
  /** Ends the session and deletes what was saved so far. */
  readonly discard: () => Promise<void>;
  /**
   * The origins the last save stored; empty when that save failed. Read only
   * once the session has ended, so it is final.
   */
  readonly savedCertificateRequests: () => readonly string[];
  /** Words a failed restart (platform hint); the cause is kept when absent. */
  readonly explainLaunchFailure?: (message: string) => string;
}

async function restartExplained(
  live: LiveRecording,
  hooks: RecordingViewHooks,
): Promise<void> {
  try {
    await live.restart();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(hooks.explainLaunchFailure?.(message) ?? message);
  }
}

export function toLiveRecordingView(
  live: LiveRecording,
  hooks: RecordingViewHooks,
  warnings: readonly string[],
): LiveRecordingView {
  let sourceDialog: RecordingUpdate['pendingDialog'] = null;
  let dialogView: DialogView | null = null;
  return {
    warnings,
    subscribe: (listener) =>
      live.subscribe((update) => {
        if (update.pendingDialog !== sourceDialog) {
          sourceDialog = update.pendingDialog;
          dialogView = toDialogView(sourceDialog);
        }
        const requests = update.isClosed
          ? hooks.savedCertificateRequests()
          : [];
        listener(toRecordingUpdateView(update, requests, dialogView));
      }),
    respondToDialog: (response) => live.respondToDialog(response),
    stop: async () => {
      await hooks.stop();
      return { certificateRequests: hooks.savedCertificateRequests() };
    },
    discard: hooks.discard,
    restart: () => restartExplained(live, hooks),
    pause: () => {
      live.pause();
    },
    resume: () => {
      live.resume();
    },
  };
}
