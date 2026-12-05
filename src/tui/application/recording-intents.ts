import type { AppStore } from './app-store.ts';
import type { Handlers } from './intent-handlers.ts';
import type { RecordingFlow } from './recording-flow.ts';
import type { ScreenRouter } from './screen-router.ts';

export type RecordingHandlers = Pick<
  Handlers,
  | 'stop-recording'
  | 'request-discard'
  | 'toggle-pause'
  | 'request-restart'
  | 'answer-confirm'
  | 'respond-dialog'
>;

/** The intents that mean something on the recording screen. */
export function recordingHandlers(
  store: AppStore,
  flows: {
    readonly recording: RecordingFlow;
    readonly router: ScreenRouter;
  },
): RecordingHandlers {
  return {
    'stop-recording': () => flows.recording.stop(),
    'request-discard': () => {
      store.dispatch({ type: 'request-discard' });
    },
    'toggle-pause': () => {
      flows.recording.togglePause();
    },
    'request-restart': () => flows.recording.requestRestart(),
    'answer-confirm': (intent) => flows.router.answerConfirm(intent.isYes),
    'respond-dialog': (intent) =>
      flows.recording.respondToDialog(intent.action),
  };
}
