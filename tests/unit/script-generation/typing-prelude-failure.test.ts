import { describe, expect, it } from 'vitest';

import {
  failureSignal,
  never,
  outcomeOf,
  untilWaiting,
} from '../../support/failure-signal.ts';
import {
  loadTypingPrelude,
  seededRandom,
} from '../../support/load-input-preludes.ts';
import type { TypingLocator } from '../../support/load-input-preludes.ts';

const { createTyping, planTyping } = loadTypingPrelude();

const BLOCK = new Error('Blocked by probe');

interface Hanging {
  readonly isSleepHanging?: boolean;
  readonly keyCall?: () => Promise<void>;
  readonly clickCall?: () => Promise<void>;
  readonly readCall?: () => Promise<string>;
  readonly countCall?: () => Promise<number>;
}

function typingWith(
  hanging: Hanging,
  isFocused: boolean,
  signal = failureSignal(),
) {
  const typing = createTyping({
    pointing: { lead: () => Promise.resolve({ position: null }) },
    sleep: hanging.isSleepHanging === true ? never : () => Promise.resolve(),
    now: () => 0,
    guard: signal.guard,
    isFailed: signal.isFailed,
  });
  const field: TypingLocator = {
    click: hanging.clickCall ?? (() => Promise.resolve()),
    count: hanging.countCall ?? (() => Promise.resolve(1)),
    inputValue: hanging.readCall ?? (() => Promise.resolve('')),
    fill: () => Promise.resolve(),
    pressSequentially: hanging.keyCall ?? (() => Promise.resolve()),
    press: hanging.keyCall ?? (() => Promise.resolve()),
    page: () => ({ locator: (selector) => selector, isClosed: () => false }),
    and: () => ({ count: () => Promise.resolve(1) }),
  };
  const run = typing.lead(field, {
    rhythm: planTyping('abc', seededRandom(3)),
    deadline: null,
    isFocused,
    random: seededRandom(4),
    arm: () => undefined,
  });
  return { signal, run, typing, field };
}

async function outcomeAfterBlock(hanging: Hanging, isFocused: boolean) {
  const { signal, run } = typingWith(hanging, isFocused);
  await untilWaiting();
  signal.fail(BLOCK);
  return outcomeOf(run);
}

describe('src/script-generation/domain/typing-prelude.ts', () => {
  describe('a failure of the replay during the lead', () => {
    it('ends the wait for the next key at once', async () => {
      expect(await outcomeAfterBlock({ isSleepHanging: true }, true)).toBe(
        BLOCK,
      );
    });

    it('ends a key call that is still running at once', async () => {
      expect(await outcomeAfterBlock({ keyCall: never }, true)).toBe(BLOCK);
    });

    it('ends the click into the field at once', async () => {
      expect(await outcomeAfterBlock({ clickCall: never }, false)).toBe(BLOCK);
    });

    it('ends the read of the current value at once', async () => {
      expect(await outcomeAfterBlock({ readCall: never }, true)).toBe(BLOCK);
    });

    it('is rethrown from a key that failed because of it, not swallowed as a typing error', async () => {
      const signal = failureSignal();
      const failing = typingWith(
        {
          keyCall: () => {
            signal.fail(BLOCK);
            return Promise.reject(new Error('key failed'));
          },
        },
        true,
        signal,
      );

      expect(await outcomeOf(failing.run)).toStrictEqual(
        new Error('key failed'),
      );
    });

    it('is still swallowed while the replay is healthy', async () => {
      const healthy = typingWith(
        { keyCall: () => Promise.reject(new Error('key failed')) },
        true,
      );

      expect(await outcomeOf(healthy.run)).toBe('resolved');
    });
  });

  describe('a failure of the replay during the finish', () => {
    it('ends the check for a field that went away at once', async () => {
      const typed = typingWith({ countCall: never }, true);
      await typed.run;
      const finish = typed.typing.finish(typed.field, 'abc');
      await untilWaiting();

      typed.signal.fail(BLOCK);

      expect(await outcomeOf(finish)).toBe(BLOCK);
    });
  });
});
