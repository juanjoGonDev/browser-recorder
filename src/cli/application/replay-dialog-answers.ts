import type { DialogAnswer, DialogAsker } from './ports/dialog-asker.ts';
import type { RunView } from './ports/replay-command-services.ts';

/** Asks for each waiting dialog once, one at a time, and sends the answer. */
export function createDialogResponder(
  asker: DialogAsker,
  send: (answer: DialogAnswer) => void,
): (view: RunView) => void {
  let isAsking = false;
  return (view) => {
    const dialog = view.pendingDialog ?? null;
    if (dialog === null || isAsking) return;
    isAsking = true;
    void asker.ask(dialog).then((answer) => {
      send(answer);
      isAsking = false;
    });
  };
}
