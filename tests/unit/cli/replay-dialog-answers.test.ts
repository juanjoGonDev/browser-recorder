import { describe, expect, it } from 'vitest';

import type { DialogAnswer } from '../../../src/cli/application/ports/dialog-asker.ts';
import { createDialogResponder } from '../../../src/cli/application/replay-dialog-answers.ts';
import type { DialogView } from '../../../src/cli/application/ports/replay-command-services.ts';
import { stepView } from '../../support/cli-fakes.ts';

const CONFIRM: DialogView = {
  dialogType: 'confirm',
  message: 'Sure?',
  defaultValue: '',
};

function setup(answer: DialogAnswer | Promise<DialogAnswer>) {
  const asked: DialogView[] = [];
  const answers: DialogAnswer[] = [];
  const respond = createDialogResponder(
    {
      ask: (dialog) => {
        asked.push(dialog);
        return Promise.resolve(answer);
      },
      close: () => undefined,
    },
    (reply) => answers.push(reply),
  );
  return { asked, answers, respond };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('src/cli/application/replay-dialog-answers.ts', () => {
  it('asks once for a waiting dialog and sends the answer', async () => {
    const { asked, answers, respond } = setup({
      action: 'accept',
      promptText: null,
    });
    const view = stepView(['running'], { pendingDialog: CONFIRM });
    respond(view);
    respond(view);
    await flush();
    expect(asked).toStrictEqual([CONFIRM]);
    expect(answers).toStrictEqual([{ action: 'accept', promptText: null }]);
  });

  it('asks again for the next dialog once the first was answered', async () => {
    const { asked, respond } = setup({ action: 'dismiss', promptText: null });
    respond(stepView(['running'], { pendingDialog: CONFIRM }));
    await flush();
    respond(stepView(['running'], { pendingDialog: null }));
    respond(stepView(['running'], { pendingDialog: { ...CONFIRM } }));
    await flush();
    expect(asked).toHaveLength(2);
  });

  it('does nothing without a waiting dialog', async () => {
    const { asked, respond } = setup({ action: 'dismiss', promptText: null });
    respond(stepView(['running']));
    await flush();
    expect(asked).toStrictEqual([]);
  });
});
