import type { AppStore } from './app-store.ts';
import type { Handlers } from './intent-handlers.ts';
import type { RecordingFlow } from './recording-flow.ts';
import type { ReplayFlow } from './replay-flow.ts';

export type ReplayHandlers = Pick<Handlers, 'cancel-replay' | 'respond-dialog'>;

/** A dialog answer goes to whichever of the two screens is waiting for it. */
export function replayHandlers(
  store: AppStore,
  recording: RecordingFlow,
  replay: ReplayFlow,
): ReplayHandlers {
  return {
    'cancel-replay': () => replay.cancel(),
    'respond-dialog': (intent) => {
      if (store.getState().screen.kind === 'replay') {
        replay.respondToDialog(intent.action);
        return undefined;
      }
      return recording.respondToDialog(intent.action);
    },
  };
}
