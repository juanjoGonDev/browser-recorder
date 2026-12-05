import type {
  LiveRecording,
  RecordingUpdate,
} from '../recording-capture/application/recording-session.ts';
import type {
  DialogView,
  LiveRecordingView,
  RecordingUpdateView,
} from '../tui/domain/app-views.ts';

function toDialogView(update: RecordingUpdate): DialogView | null {
  const dialog = update.pendingDialog;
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
): RecordingUpdateView {
  return {
    events: update.events,
    pendingDialog: toDialogView(update),
    isClosed: update.isClosed,
    isPaused: update.isPaused,
    hasCrashedPage: update.hasCrashedPage,
    certificateRequests,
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
}

export function toLiveRecordingView(
  live: LiveRecording,
  hooks: RecordingViewHooks,
  warnings: readonly string[],
): LiveRecordingView {
  return {
    warnings,
    subscribe: (listener) =>
      live.subscribe((update) => {
        const requests = update.isClosed
          ? hooks.savedCertificateRequests()
          : [];
        listener(toRecordingUpdateView(update, requests));
      }),
    respondToDialog: (response) => live.respondToDialog(response),
    stop: async () => {
      await hooks.stop();
      return { certificateRequests: hooks.savedCertificateRequests() };
    },
    discard: hooks.discard,
    restart: () => live.restart(),
    pause: () => {
      live.pause();
    },
    resume: () => {
      live.resume();
    },
  };
}
