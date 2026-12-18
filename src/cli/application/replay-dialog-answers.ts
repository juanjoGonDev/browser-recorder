import type { DialogReply } from '../../shared/domain/recording-event.ts';
import type { DialogAsker } from './ports/dialog-asker.ts';
import type { RunView } from './ports/replay-command-services.ts';

export const INPUT_ENDED_MESSAGE = 'input ended while a dialog was waiting';

export interface DialogResponderHandlers {
  readonly send: (reply: DialogReply) => void;
  readonly fail: (message: string) => void;
}

export interface DialogResponder {
  respond(view: RunView): void;
  stop(): void;
}

function messageOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function createDialogResponder(
  asker: DialogAsker,
  handlers: DialogResponderHandlers,
): DialogResponder {
  let isAsking = false;
  let isStopped = false;
  const finish = (outcome: () => void): void => {
    isAsking = false;
    if (!isStopped) outcome();
  };
  return {
    respond(view) {
      const dialog = view.pendingDialog ?? null;
      if (dialog === null || isAsking || isStopped) return;
      isAsking = true;
      asker
        .ask(dialog)
        .then(
          (answer) => {
            finish(() => {
              if (answer === null) handlers.fail(INPUT_ENDED_MESSAGE);
              else handlers.send({ ...answer, dialogId: dialog.id });
            });
          },
          (reason: unknown) => {
            finish(() => {
              handlers.fail(messageOf(reason));
            });
          },
        )
        .catch(() => undefined);
    },
    stop() {
      isStopped = true;
    },
  };
}
