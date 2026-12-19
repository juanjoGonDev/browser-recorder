import { describe, expect, it } from 'vitest';

import {
  loadTypingPrelude,
  seededRandom,
  virtualTime,
} from '../../support/load-input-preludes.ts';
import type { TypingLocator } from '../../support/load-input-preludes.ts';

const { createTyping, planTyping } = loadTypingPrelude();

const VALUE = 'hola mundo';
// What a key call spends besides its hold: finding the field, focusing it and
// sending the key down to a page whose key listeners take their time. Quick
// stays inside the per-key overhead the rhythm plans for; the slow ones are a
// loaded runner, both above the 50 ms the key release floor used to grant.
const QUICK_ROUND_TRIPS_MS = 4;
const SLOW_ROUND_TRIPS_MS = 60;
const VERY_SLOW_ROUND_TRIPS_MS = 200;
const SWEEP_FROM_MS = 300;
const SWEEP_TO_MS = 3000;
const SWEEP_STEP_MS = 10;
const FAR_SPARE_MS = 500;

interface KeyCallOptions {
  readonly delay: number;
  readonly timeout: number;
}

const timeoutError = (timeout: number): Error =>
  new Error(`Timeout ${String(timeout)}ms exceeded.`);

// A key call the way Patchright runs it: its round trips before the key goes
// down, then the hold, then the key up. Its timeout ends it wherever it is, so
// a key that is down by then never comes up.
function keyCalls(
  clock: ReturnType<typeof virtualTime>,
  roundTripsFor: (call: number) => number,
  events: string[],
) {
  let calls = 0;
  return async (key: string, { delay, timeout }: KeyCallOptions) => {
    const downAtMs = roundTripsFor(calls);
    calls += 1;
    if (timeout <= downAtMs) {
      await clock.sleep(timeout);
      throw timeoutError(timeout);
    }
    await clock.sleep(downAtMs);
    events.push(`keydown:${key}`);
    if (timeout <= downAtMs + delay) {
      await clock.sleep(timeout - downAtMs);
      throw timeoutError(timeout);
    }
    await clock.sleep(delay);
    events.push(`keyup:${key}`);
  };
}

async function typeOnRunner(
  roundTripsFor: (call: number) => number,
  deadline: number,
): Promise<string[]> {
  const clock = virtualTime();
  const events: string[] = [];
  const typing = createTyping({
    pointing: { lead: () => Promise.resolve({ position: null }) },
    sleep: clock.sleep,
    now: clock.now,
    guard: (promise) => promise,
    isFailed: () => false,
  });
  const press = keyCalls(clock, roundTripsFor, events);
  const field: TypingLocator = {
    click: () => Promise.resolve(),
    count: () => Promise.resolve(1),
    inputValue: () => Promise.resolve(''),
    fill: () => Promise.resolve(),
    pressSequentially: press,
    press,
    and: () => ({ count: () => Promise.resolve(1) }),
    page: () => ({ locator: (selector) => selector, isClosed: () => false }),
  };
  await typing.lead(field, {
    rhythm: planTyping(VALUE, seededRandom(3)),
    deadline,
    isFocused: true,
    random: seededRandom(4),
    arm: () => undefined,
  });
  return events;
}

const countOf = (events: readonly string[], kind: string): number =>
  events.filter((event) => event.startsWith(`${kind}:`)).length;

describe('src/script-generation/domain/typing-prelude.ts on a slow runner', () => {
  it.each([SLOW_ROUND_TRIPS_MS, VERY_SLOW_ROUND_TRIPS_MS])(
    'lets the last key come up when its call takes %i ms of round trips right before the deadline',
    async (slowMs) => {
      const lastCall = Array.from(VALUE).length - 1;
      const natural = planTyping(VALUE, seededRandom(3));

      const events = await typeOnRunner(
        (call) => (call === lastCall ? slowMs : QUICK_ROUND_TRIPS_MS),
        natural.totalMs + FAR_SPARE_MS,
      );

      expect(events).toStrictEqual(
        Array.from(VALUE).flatMap((key) => [`keydown:${key}`, `keyup:${key}`]),
      );
    },
  );

  it.each([SLOW_ROUND_TRIPS_MS, VERY_SLOW_ROUND_TRIPS_MS])(
    'leaves no key down in any window when every key call takes %i ms of round trips',
    async (slowMs) => {
      const leftDown: number[] = [];
      let typed = 0;
      for (
        let windowMs = SWEEP_FROM_MS;
        windowMs <= SWEEP_TO_MS;
        windowMs += SWEEP_STEP_MS
      ) {
        const events = await typeOnRunner(() => slowMs, windowMs);
        typed += countOf(events, 'keydown');
        if (countOf(events, 'keydown') !== countOf(events, 'keyup')) {
          leftDown.push(windowMs);
        }
      }

      expect(leftDown).toStrictEqual([]);
      expect(typed).toBeGreaterThan(0);
    },
  );
});
