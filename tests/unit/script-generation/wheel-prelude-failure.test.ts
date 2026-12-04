import { describe, expect, it } from 'vitest';

import {
  failureSignal,
  outcomeOf,
  untilWaiting,
} from '../../support/failure-signal.ts';
import {
  loadWheelPrelude,
  seededRandom,
} from '../../support/load-input-preludes.ts';
import type {
  WheelPage,
  WheelProbeState,
} from '../../support/load-input-preludes.ts';

const { createWheeling, constants } = loadWheelPrelude();

const BLOCK = new Error('Blocked by probe');
const LIST_BOX = { x: 100, y: 200, width: 300, height: 120 };
const FOUND: WheelProbeState = {
  isFound: true,
  fractions: [[0.5, 0.5]],
  error: '',
};

interface Hanging {
  readonly isTickWaitHanging?: boolean;
  readonly isSettlePollHanging?: boolean;
  readonly isWheelHanging?: boolean;
  readonly isPositionHanging?: boolean;
}

// The lead is raced against the failure as a whole, so the inner guards show
// only in what the abandoned work does afterwards: a held call is released
// after the failure, and a guarded lead must not make another call.
function wheelingWith(hanging: Hanging) {
  const signal = failureSignal();
  const calls: string[] = [];
  const releases: (() => void)[] = [];
  const held = (): Promise<void> =>
    new Promise<void>((resolve) => releases.push(resolve));
  const page: WheelPage = {
    mouse: {
      wheel: () => {
        calls.push('wheel');
        return hanging.isWheelHanging === true ? held() : Promise.resolve();
      },
    },
  };
  const sleep = (ms: number): Promise<void> => {
    calls.push('sleep');
    const isPoll = ms === constants.WHEEL_POLL_MS;
    const isHanging = isPoll
      ? hanging.isSettlePollHanging === true
      : hanging.isTickWaitHanging === true;
    return isHanging ? held() : Promise.resolve();
  };
  const wheeling = createWheeling({
    scrolling: {
      withSession: (...call) => call[1]({ id: 'session' }),
      probeElement: () =>
        Promise.resolve({ type: 'probe', worlds: [7], states: [FOUND] }),
      worldsOf: () => Promise.resolve([7]),
      callInWorld: (_where, fn) => {
        if (fn.name === 'readWheelProbe') return Promise.resolve(FOUND);
        if (fn.name === 'readWheelPosition') {
          calls.push('position');
          return hanging.isPositionHanging === true
            ? held().then(() => [0, 0])
            : Promise.resolve([0, 0]);
        }
        return Promise.resolve(null);
      },
      scrollTo: () => Promise.resolve(),
      scrollWithin: () => Promise.resolve(),
      positionOf: () => Promise.resolve<[number, number]>([0, 0]),
    },
    pointing: {
      measure: () => Promise.resolve(LIST_BOX),
      visibleOf: () => Promise.resolve({ width: 1280, height: 720 }),
      glide: () => Promise.resolve({ x: 101, y: 201 }),
    },
    sleep,
    timeout: () => new Promise<never>(() => undefined),
    now: () => 0,
    guard: signal.guard,
    isFailed: signal.isFailed,
  });
  const run = wheeling.lead(page, [{ name: 'list' }], {
    goal: [0, 900],
    random: seededRandom(3),
    approachRandom: seededRandom(4),
    deadline: null,
  });
  return {
    signal,
    run,
    calls,
    release: () => {
      for (const go of releases) go();
    },
  };
}

async function outcomeAfterBlock(
  hanging: Hanging,
): Promise<{ readonly outcome: unknown; readonly callsAfter: number }> {
  const { signal, run, calls, release } = wheelingWith(hanging);
  await untilWaiting();
  signal.fail(BLOCK);
  const outcome = await outcomeOf(run);
  const callsBefore = calls.length;
  release();
  await untilWaiting();
  return { outcome, callsAfter: calls.length - callsBefore };
}

describe('src/script-generation/domain/wheel-prelude.ts', () => {
  describe('a failure of the replay during the wheel', () => {
    it('ends the wait for the next tick at once', async () => {
      expect(
        await outcomeAfterBlock({ isTickWaitHanging: true }),
      ).toStrictEqual({
        outcome: BLOCK,
        callsAfter: 0,
      });
    });

    it('ends a wheel tick that is still running at once', async () => {
      expect(await outcomeAfterBlock({ isWheelHanging: true })).toStrictEqual({
        outcome: BLOCK,
        callsAfter: 0,
      });
    });

    it('ends the read of the scroll position at once', async () => {
      expect(
        await outcomeAfterBlock({ isPositionHanging: true }),
      ).toStrictEqual({
        outcome: BLOCK,
        callsAfter: 0,
      });
    });

    it('ends the settle poll at once', async () => {
      expect(
        await outcomeAfterBlock({ isSettlePollHanging: true }),
      ).toStrictEqual({
        outcome: BLOCK,
        callsAfter: 0,
      });
    });

    it('ends quietly when nothing hangs and the wheel just stops', async () => {
      const { run } = wheelingWith({});

      expect(await outcomeOf(run)).toBe('resolved');
    });
  });
});
