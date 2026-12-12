import { describe, expect, it } from 'vitest';

import type { DialogAsker } from '../../../src/cli/application/ports/dialog-asker.ts';
import { createDialogResponder } from '../../../src/cli/application/replay-dialog-answers.ts';
import type {
  DialogAnswer,
  DialogReply,
  IdentifiedDialog,
} from '../../../src/shared/domain/recording-event.ts';
import { stepView } from '../../support/cli-fakes.ts';

const CONFIRM: IdentifiedDialog = {
  id: 7,
  dialogType: 'confirm',
  message: 'Sure?',
  defaultValue: '',
};

function setup(outcome: () => Promise<DialogAnswer | null>) {
  const asked: IdentifiedDialog[] = [];
  const replies: DialogReply[] = [];
  const failures: string[] = [];
  const asker: DialogAsker = {
    ask: (dialog) => {
      asked.push(dialog as IdentifiedDialog);
      return outcome();
    },
    close: () => undefined,
  };
  const responder = createDialogResponder(asker, {
    send: (reply) => replies.push(reply),
    fail: (message) => failures.push(message),
  });
  return { asked, replies, failures, responder };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const accept = () =>
  Promise.resolve({ action: 'accept' as const, promptText: null });

describe('src/cli/application/replay-dialog-answers.ts', () => {
  it('asks once for a waiting dialog and sends the answer bound to its id', async () => {
    const { asked, replies, responder } = setup(accept);
    const view = stepView(['running'], { pendingDialog: CONFIRM });
    responder.respond(view);
    responder.respond(view);
    await flush();
    expect(asked).toStrictEqual([CONFIRM]);
    expect(replies).toStrictEqual([
      { dialogId: 7, action: 'accept', promptText: null },
    ]);
  });

  it('asks again for the next dialog once the first was answered', async () => {
    const { asked, responder } = setup(accept);
    responder.respond(stepView(['running'], { pendingDialog: CONFIRM }));
    await flush();
    responder.respond(stepView(['running'], { pendingDialog: null }));
    responder.respond(
      stepView(['running'], { pendingDialog: { ...CONFIRM, id: 8 } }),
    );
    await flush();
    expect(asked.map((dialog) => dialog.id)).toStrictEqual([7, 8]);
  });

  it('does nothing without a waiting dialog', async () => {
    const { asked, responder } = setup(accept);
    responder.respond(stepView(['running']));
    await flush();
    expect(asked).toStrictEqual([]);
  });

  it('fails instead of inventing an answer when the input ended', async () => {
    const { replies, failures, responder } = setup(() => Promise.resolve(null));
    responder.respond(stepView(['running'], { pendingDialog: CONFIRM }));
    await flush();
    expect(replies).toStrictEqual([]);
    expect(failures).toStrictEqual(['input ended while a dialog was waiting']);
  });

  it('fails with the reason and keeps asking later when the asker rejects', async () => {
    let calls = 0;
    const { asked, failures, responder } = setup(() => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error('boom')) : accept();
    });
    responder.respond(stepView(['running'], { pendingDialog: CONFIRM }));
    await flush();
    responder.respond(
      stepView(['running'], { pendingDialog: { ...CONFIRM, id: 8 } }),
    );
    await flush();
    expect(failures).toStrictEqual(['boom']);
    expect(asked).toHaveLength(2);
  });

  it('reports nothing once stopped', async () => {
    const { replies, failures, responder } = setup(() => Promise.resolve(null));
    responder.respond(stepView(['running'], { pendingDialog: CONFIRM }));
    responder.stop();
    await flush();
    expect(replies).toStrictEqual([]);
    expect(failures).toStrictEqual([]);
  });
});
