import { createInterface, type Interface } from 'node:readline';

import type { DialogAsker } from '../application/ports/dialog-asker.ts';
import type { DialogQuestion } from '../../shared/domain/recording-event.ts';
import { sanitize } from '../../shared/domain/terminal-text.ts';
import {
  dialogHeadline,
  parseDialogChoice,
} from '../domain/dialog-question.ts';

export interface ReadlineDialogDeps {
  readonly input: NodeJS.ReadableStream;
  readonly output: NodeJS.WritableStream;
}

function createLineReader(lines: Interface): () => Promise<string | null> {
  const waiting: ((line: string | null) => void)[] = [];
  const buffered: (string | null)[] = [];
  let isClosed = false;
  const deliver = (line: string | null): void => {
    const next = waiting.shift();
    if (next === undefined) buffered.push(line);
    else next(line);
  };
  lines.on('line', deliver);
  lines.on('close', () => {
    isClosed = true;
    waiting.splice(0).forEach((next) => {
      next(null);
    });
  });
  return () => {
    const ready = buffered.shift();
    if (ready !== undefined) return Promise.resolve(ready);
    if (isClosed) return Promise.resolve(null);
    return new Promise((resolve) => waiting.push(resolve));
  };
}

export function createReadlineDialogAsker(
  deps: ReadlineDialogDeps,
): DialogAsker {
  const lines = createInterface({ input: deps.input, terminal: false });
  const readLine = createLineReader(lines);
  const say = (text: string): void => {
    deps.output.write(text);
  };

  async function chooseAction(): Promise<'accept' | 'dismiss' | null> {
    for (;;) {
      say('Accept or dismiss? [a/d] ');
      const line = await readLine();
      if (line === null) return null;
      const choice = parseDialogChoice(line);
      if (choice !== null) return choice;
      say('Type a to accept or d to dismiss.\n');
    }
  }

  async function readPrompt(dialog: DialogQuestion): Promise<string | null> {
    say(`Answer [${sanitize(dialog.defaultValue)}]: `);
    const line = await readLine();
    return line === null ? null : line === '' ? dialog.defaultValue : line;
  }

  return {
    async ask(dialog) {
      say(`${dialogHeadline(dialog)}\n`);
      const action = await chooseAction();
      if (action === null) return null;
      if (action === 'dismiss') return { action, promptText: null };
      if (dialog.dialogType !== 'prompt') return { action, promptText: null };
      const text = await readPrompt(dialog);
      return text === null ? null : { action, promptText: text };
    },
    close() {
      lines.close();
    },
  };
}
