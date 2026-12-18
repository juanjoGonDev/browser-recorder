import { describe, expect, it, vi } from 'vitest';

import { dialogPrelude } from '../../../src/script-generation/domain/dialog-prelude.ts';

interface Entry {
  readonly index: number;
  readonly ordinal: number;
  readonly action: 'accept' | 'dismiss' | null;
  readonly promptText: string | null;
}

interface FakeDialog {
  readonly type: () => string;
  readonly message: () => string;
  readonly defaultValue: () => string;
  readonly accept: ReturnType<typeof vi.fn>;
  readonly dismiss: ReturnType<typeof vi.fn>;
}

interface Dialogs {
  readonly expect: (
    page: { on: (name: string, handler: unknown) => void },
    entries: readonly Entry[],
  ) => void;
  readonly deliver: (line: string) => boolean;
}

interface DialogModule {
  readonly dialogNumber: (
    seen: number,
    entries: readonly Entry[],
    skipped: ReadonlySet<number>,
  ) => number;
  readonly createDialogs: (options: {
    readonly env: Record<string, string>;
    readonly skipped: Set<number>;
    readonly print: (line: string) => void;
    readonly fail: (error: Error) => Promise<void>;
  }) => Dialogs;
}

function load(): DialogModule {
  // The prelude is source text for a script: evaluating it is the point.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(
    `${dialogPrelude}\nreturn { createDialogs, dialogNumber };`,
  ) as () => DialogModule;
  return factory();
}

const answer = (ordinal: number, rest: Partial<Entry> = {}): Entry => ({
  index: ordinal,
  ordinal,
  action: 'accept',
  promptText: null,
  ...rest,
});

const tick = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

function dialog(type = 'confirm', message = 'Sure?'): FakeDialog {
  return {
    type: () => type,
    message: () => message,
    defaultValue: () => 'preset',
    accept: vi.fn().mockResolvedValue(undefined),
    dismiss: vi.fn().mockResolvedValue(undefined),
  };
}

interface Rig {
  readonly open: (dialog: FakeDialog) => Promise<void>;
  readonly printed: string[];
  readonly failures: Error[];
  readonly dialogs: Dialogs;
}

function rig(
  entries: readonly Entry[],
  options: { canAsk?: boolean; skipped?: number[] } = {},
): Rig {
  const printed: string[] = [];
  const failures: Error[] = [];
  const handlers: ((dialog: FakeDialog) => Promise<void>)[] = [];
  const dialogs = load().createDialogs({
    env: options.canAsk === true ? { BROWSER_RECORDER_ASK_DIALOGS: '1' } : {},
    skipped: new Set(options.skipped ?? []),
    print: (line) => printed.push(line),
    fail: (error) => {
      failures.push(error);
      return Promise.resolve();
    },
  });
  dialogs.expect(
    { on: (_name, handler) => handlers.push(handler as never) },
    entries,
  );
  return {
    open: (each) => handlers[0]?.(each) ?? Promise.resolve(),
    printed,
    failures,
    dialogs,
  };
}

describe('src/script-generation/domain/dialog-prelude.ts', () => {
  describe('dialogNumber', () => {
    const { dialogNumber } = load();

    it.each([
      { seen: 1, entries: [], skipped: [], expected: 1 },
      { seen: 2, entries: [answer(1), answer(2)], skipped: [], expected: 2 },
      {
        seen: 1,
        entries: [answer(1, { index: 7 })],
        skipped: [7],
        expected: 2,
      },
      {
        seen: 1,
        entries: [answer(1, { index: 7 }), answer(2, { index: 8 })],
        skipped: [7, 8],
        expected: 3,
      },
      {
        seen: 1,
        entries: [answer(5, { index: 7 })],
        skipped: [7],
        expected: 1,
      },
    ])(
      'counts dialog $seen of $entries.length entries, $skipped skipped, as $expected',
      ({ seen, entries, skipped, expected }) => {
        expect(dialogNumber(seen, entries, new Set(skipped))).toBe(expected);
      },
    );
  });

  describe('a recorded answer', () => {
    it('answers each dialog with the entry of its own number', async () => {
      const test = rig([
        answer(1, { promptText: 'typed' }),
        answer(2, { action: 'dismiss' }),
      ]);
      const first = dialog('prompt');
      const second = dialog();
      await test.open(first);
      await test.open(second);
      expect(first.accept).toHaveBeenCalledWith('typed');
      expect(second.dismiss).toHaveBeenCalledOnce();
      expect(test.failures).toEqual([]);
    });

    it('accepts without text when none was typed', async () => {
      const test = rig([answer(1)]);
      const only = dialog();
      await test.open(only);
      expect(only.accept).toHaveBeenCalledWith(undefined);
    });

    it('never answers with the entry of a later dialog', async () => {
      const test = rig([answer(2)]);
      const only = dialog('confirm', 'Delete it?');
      await test.open(only);
      expect(only.accept).not.toHaveBeenCalled();
      expect(only.dismiss).toHaveBeenCalledOnce();
      expect(test.failures[0]?.message).toMatch(
        /confirm dialog "Delete it\?".*number 1/u,
      );
    });

    it('treats an entry without an action as no answer', async () => {
      const test = rig([answer(1, { action: null })]);
      const only = dialog();
      await test.open(only);
      expect(only.accept).not.toHaveBeenCalled();
      expect(test.failures).toHaveLength(1);
    });

    it('skips the entries of steps that do not run', async () => {
      const test = rig(
        [answer(1, { action: 'dismiss', index: 3 }), answer(2, { index: 4 })],
        { skipped: [3] },
      );
      const only = dialog();
      await test.open(only);
      expect(only.accept).toHaveBeenCalledOnce();
      expect(only.dismiss).not.toHaveBeenCalled();
    });
  });

  describe('without a recorded answer', () => {
    it('fails the run and names the dialog when it cannot ask', async () => {
      const test = rig([]);
      await test.open(dialog('alert', 'Saved'));
      expect(test.failures[0]?.message).toBe(
        'The alert dialog "Saved" (number 1 on its tab) has no recorded answer. Replay it from the terminal or the TUI to answer it, or record the answer.',
      );
      expect(test.printed).toEqual([]);
    });

    it('prints a marker and waits for the answer when it can ask', async () => {
      const test = rig([], { canAsk: true });
      const asked = dialog('prompt', 'Name?');
      const pending = test.open(asked);
      await tick();
      expect(test.printed).toEqual([
        `::dialog 1 ${JSON.stringify({ dialogType: 'prompt', message: 'Name?', defaultValue: 'preset' })}`,
      ]);
      expect(asked.accept).not.toHaveBeenCalled();
      expect(
        test.dialogs.deliver('dialog 1 {"action":"accept","promptText":"Ana"}'),
      ).toBe(true);
      await pending;
      expect(asked.accept).toHaveBeenCalledWith('Ana');
    });

    it('dismisses when the person dismisses, and asks one dialog at a time', async () => {
      const test = rig([], { canAsk: true });
      const first = dialog();
      const second = dialog();
      const firstDone = test.open(first);
      const secondDone = test.open(second);
      await tick();
      expect(test.printed).toHaveLength(1);
      test.dialogs.deliver('dialog 1 {"action":"dismiss","promptText":null}');
      await firstDone;
      await tick();
      expect(first.dismiss).toHaveBeenCalledOnce();
      expect(test.printed).toHaveLength(2);
      test.dialogs.deliver('dialog 2 {"action":"accept","promptText":null}');
      await secondDone;
      expect(second.accept).toHaveBeenCalledOnce();
    });

    it.each([
      'abort',
      'dialog 9 {"action":"accept"}',
      'dialog x',
      'dialog 1 {nope',
    ])('ignores the line %j', async (line) => {
      const test = rig([], { canAsk: true });
      void test.open(dialog());
      await tick();
      expect(test.dialogs.deliver(line)).toBe(false);
    });
  });
});
