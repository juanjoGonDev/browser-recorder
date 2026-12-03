import type { AppStore } from './app-store.ts';
import type { LibraryFlow } from './library-flow.ts';
import type { RecordingFlow } from './recording-flow.ts';

export interface ScreenFlows {
  readonly library: LibraryFlow;
  readonly recording: RecordingFlow;
}

export interface ScreenRouter {
  /** Enter: saves what the open screen or mode edits. */
  submit(): Promise<void>;
  /** Esc: leaves the open mode or screen. */
  cancel(): Promise<void> | undefined;
  /** An answer to the open yes/no prompt. */
  answerConfirm(isYes: boolean): Promise<void>;
  /** Last resort: shows an unexpected failure where the user is looking. */
  report(message: string): void;
}

export function createScreenRouter(
  store: AppStore,
  flows: ScreenFlows,
): ScreenRouter {
  return {
    async submit() {
      const { kind } = store.getState().screen;
      if (kind === 'new-recording') await flows.recording.submitForm();
      else if (kind === 'library') await flows.library.submit();
    },
    cancel() {
      const { kind } = store.getState().screen;
      if (kind === 'new-recording') {
        store.dispatch({ type: 'navigate', target: 'main-menu' });
      } else if (kind === 'library') {
        store.dispatch({ type: 'cancel-mode' });
      } else {
        return flows.library.show();
      }
      return undefined;
    },
    async answerConfirm(isYes) {
      const { kind } = store.getState().screen;
      if (kind === 'recording') await flows.recording.answerDiscard(isYes);
      else await flows.library.answerDelete(isYes);
    },
    report(message) {
      const { kind } = store.getState().screen;
      if (kind === 'new-recording') {
        store.dispatch({ type: 'form-error', message });
      } else if (kind === 'library') {
        store.dispatch({ type: 'library-error', message });
      }
    },
  };
}
