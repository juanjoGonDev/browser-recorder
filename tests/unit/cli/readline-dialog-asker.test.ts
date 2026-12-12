import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { createReadlineDialogAsker } from '../../../src/cli/adapters/readline-dialog-asker.ts';
import type { DialogQuestion } from '../../../src/cli/application/ports/dialog-asker.ts';

const CONFIRM: DialogQuestion = {
  dialogType: 'confirm',
  message: 'Delete it?',
  defaultValue: '',
};
const PROMPT: DialogQuestion = {
  dialogType: 'prompt',
  message: 'Name?',
  defaultValue: 'Ana',
};

function rig() {
  const input = new PassThrough();
  const output = new PassThrough();
  let written = '';
  output.on('data', (chunk: Buffer) => {
    written += chunk.toString('utf8');
  });
  const asker = createReadlineDialogAsker({ input, output });
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
  return { asker, input, written: () => written, tick };
}

describe('src/cli/adapters/readline-dialog-asker.ts', () => {
  it('shows the dialog text and takes accept or dismiss', async () => {
    const { asker, input, written, tick } = rig();
    const answer = asker.ask(CONFIRM);
    await tick();
    input.write('d\n');
    await expect(answer).resolves.toStrictEqual({
      action: 'dismiss',
      promptText: null,
    });
    expect(written()).toContain(
      'The page opened a confirm dialog: "Delete it?"',
    );
    asker.close();
  });

  it('asks again after an answer it cannot read', async () => {
    const { asker, input, written, tick } = rig();
    const answer = asker.ask(CONFIRM);
    await tick();
    input.write('perhaps\n');
    await tick();
    input.write('a\n');
    await expect(answer).resolves.toStrictEqual({
      action: 'accept',
      promptText: null,
    });
    expect(written()).toContain('Type a to accept or d to dismiss');
    asker.close();
  });

  it('takes the typed text of a prompt, or its default on an empty line', async () => {
    const { asker, input, tick } = rig();
    const typed = asker.ask(PROMPT);
    await tick();
    input.write('a\nBea\n');
    await expect(typed).resolves.toStrictEqual({
      action: 'accept',
      promptText: 'Bea',
    });
    const kept = asker.ask(PROMPT);
    await tick();
    input.write('a\n\n');
    await expect(kept).resolves.toStrictEqual({
      action: 'accept',
      promptText: 'Ana',
    });
    asker.close();
  });

  it('dismisses when the input ends', async () => {
    const { asker, input, tick } = rig();
    const answer = asker.ask(CONFIRM);
    await tick();
    input.end();
    await expect(answer).resolves.toStrictEqual({
      action: 'dismiss',
      promptText: null,
    });
  });
});
