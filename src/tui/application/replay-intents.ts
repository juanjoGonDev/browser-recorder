import type { Handlers } from './intent-handlers.ts';
import type { ReplayFlow } from './replay-flow.ts';
import type { ScreenRouter } from './screen-router.ts';

export type ReplayHandlers = Pick<Handlers, 'cancel-replay' | 'respond-dialog'>;

export function replayHandlers(
  replay: ReplayFlow,
  router: ScreenRouter,
): ReplayHandlers {
  return {
    'cancel-replay': () => replay.cancel(),
    'respond-dialog': (intent) => router.respondToDialog(intent.action),
  };
}
