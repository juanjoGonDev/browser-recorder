import { describe, expect, it } from 'vitest';

import {
  loadTypingPrelude,
  seededRandom,
} from '../../support/load-input-preludes.ts';
import type { TypingLocator } from '../../support/load-input-preludes.ts';

const { createTyping, planTyping } = loadTypingPrelude();

function setup(
  isFocused: boolean,
  onPointing: (signal: { isStopped: boolean }) => void = () => undefined,
) {
  const signal = { isStopped: false };
  const calls = { keys: 0, clicks: 0 };
  let release: () => void = () => undefined;
  const typing = createTyping({
    pointing: {
      lead: () => {
        onPointing(signal);
        return Promise.resolve({ position: null });
      },
    },
    sleep: () => Promise.resolve(),
    now: () => 0,
    guard: <T>(promise: Promise<T>) => promise,
    isFailed: () => false,
  });
  const field: TypingLocator = {
    click: () => {
      calls.clicks += 1;
      return Promise.resolve();
    },
    count: () => Promise.resolve(1),
    inputValue: () => Promise.resolve(''),
    fill: () => Promise.resolve(),
    pressSequentially: () => {
      calls.keys += 1;
      return isFocused && calls.keys === 1
        ? new Promise<void>((resolve) => {
            release = resolve;
          })
        : Promise.resolve();
    },
    press: () => Promise.resolve(),
    page: () => ({ locator: (selector) => selector, isClosed: () => false }),
    and: () => ({ count: () => Promise.resolve(1) }),
  };
  const run = typing.lead(field, {
    rhythm: planTyping('abc', seededRandom(3)),
    deadline: null,
    isFocused,
    random: seededRandom(4),
    arm: () => undefined,
    signal,
  });
  return {
    signal,
    calls,
    run,
    release: () => {
      release();
    },
  };
}

describe('src/script-generation/domain/typing-prelude.ts', () => {
  describe('a lead whose step moved on', () => {
    it('presses no more keys after a key in flight returns late', async () => {
      const { signal, calls, run, release } = setup(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
      signal.isStopped = true;
      release();
      await run.catch(() => undefined);

      expect(calls.keys).toBe(1);
    });

    it('does not click into the field once its approach was abandoned', async () => {
      const made = setup(false, (signal) => {
        signal.isStopped = true;
      });
      await made.run.catch(() => undefined);

      expect(made.calls.clicks).toBe(0);
    });

    it('types every key while the lead is still wanted', async () => {
      const { calls, run, release } = setup(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
      release();
      await run;

      expect(calls.keys).toBe(3);
    });
  });
});
