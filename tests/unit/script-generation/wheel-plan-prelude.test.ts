import { describe, expect, it } from 'vitest';

import {
  loadWheelPlanPrelude,
  seededRandom,
} from '../../support/load-input-preludes.ts';
import type { WheelPlan } from '../../support/load-input-preludes.ts';

const { planWheel, fitWheel, wheelSpanMs, constants } = loadWheelPlanPrelude();

const SEEDS = Array.from({ length: 100 }, (_, seed) => seed + 1);
const DISTANCES = [1, 7, 99, 100, 101, 250, 950, 2999, 3200, 100_000];

function plan(dx: number, dy: number, seed = 7): WheelPlan {
  const result = planWheel({ dx, dy }, seededRandom(seed));
  if (result === null) throw new Error('expected a wheel plan');
  return result;
}

const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

describe('src/script-generation/domain/wheel-plan-prelude.ts', () => {
  describe('the ticks', () => {
    it.each(DISTANCES)(
      'add up to exactly %d px down and to the same up',
      (distance) => {
        for (const sign of [1, -1]) {
          const ticks = plan(0, sign * distance).ticks;
          expect(sum(ticks.map((tick) => tick.dy))).toBe(sign * distance);
          expect(sum(ticks.map((tick) => tick.dx))).toBe(0);
        }
      },
    );

    it('add up on both axes at once', () => {
      const ticks = plan(-340, 777).ticks;
      expect(sum(ticks.map((tick) => tick.dx))).toBe(-340);
      expect(sum(ticks.map((tick) => tick.dy))).toBe(777);
      expect(ticks.length).toBeGreaterThan(1);
    });

    it('never exceed what is left and never go the other way', () => {
      for (const distance of DISTANCES) {
        for (const seed of SEEDS.slice(0, 10)) {
          let remaining = distance;
          for (const tick of plan(0, distance, seed).ticks) {
            expect(tick.dy).toBeGreaterThan(0);
            expect(tick.dy).toBeLessThanOrEqual(remaining);
            remaining -= tick.dy;
          }
          expect(remaining).toBe(0);
        }
      }
    });

    it('are one notch each, with the remainder last, up to the cap', () => {
      const notch = constants.WHEEL_NOTCH_PX;
      const ticks = plan(0, 350).ticks;
      expect(ticks.map((tick) => tick.dy)).toStrictEqual([
        notch,
        notch,
        notch,
        350 - 3 * notch,
      ]);
    });

    it('are at most WHEEL_MAX_TICKS however far the scroll goes', () => {
      const cap = constants.WHEEL_MAX_TICKS;
      expect(plan(0, 100_000).ticks).toHaveLength(cap);
      expect(plan(0, cap * constants.WHEEL_NOTCH_PX).ticks).toHaveLength(cap);
      expect(plan(0, 1).ticks).toHaveLength(1);
    });

    it('do not exist for a scroll of no distance', () => {
      expect(planWheel({ dx: 0, dy: 0 }, seededRandom(1))).toBeNull();
    });
  });

  describe('the timing', () => {
    it('starts at once, groups ticks in bursts and ends the last burst', () => {
      const typed = plan(0, 3000);
      const ends = typed.ticks.flatMap((tick, index) =>
        tick.isBurstEnd ? [index] : [],
      );
      expect(typed.ticks[0]?.gapMs).toBe(0);
      expect(typed.ticks.at(-1)?.isBurstEnd).toBe(true);
      const lengths = ends.map((end, index) => end - (ends[index - 1] ?? -1));
      for (const length of lengths.slice(0, -1)) {
        expect(length).toBeGreaterThanOrEqual(constants.WHEEL_BURST_TICKS_MIN);
        expect(length).toBeLessThanOrEqual(constants.WHEEL_BURST_TICKS_MAX);
      }
      expect(lengths.length).toBeGreaterThan(3);
    });

    it('spaces ticks inside a burst between the fast and the slow gap, and bursts by a pause', () => {
      const fast = constants.WHEEL_TICK_FAST_MS * 0.85;
      const slow = constants.WHEEL_TICK_SLOW_MS * 1.15;
      for (const seed of SEEDS) {
        const { ticks } = plan(0, 3000, seed);
        ticks.forEach((tick, index) => {
          if (index === 0) return;
          const isNewBurst = ticks[index - 1]?.isBurstEnd;
          if (isNewBurst) {
            expect(tick.gapMs).toBeGreaterThanOrEqual(
              constants.WHEEL_BURST_PAUSE_MIN_MS,
            );
            expect(tick.gapMs).toBeLessThanOrEqual(
              constants.WHEEL_BURST_PAUSE_MAX_MS,
            );
          } else {
            expect(tick.gapMs).toBeGreaterThanOrEqual(fast - 1e-9);
            expect(tick.gapMs).toBeLessThanOrEqual(slow + 1e-9);
          }
        });
      }
    });

    it('lasts the sum of its gaps and is the same for the same values', () => {
      const typed = plan(0, 1500, 3);
      expect(typed.totalMs).toBeCloseTo(
        sum(typed.ticks.map((tick) => tick.gapMs)),
        6,
      );
      expect(plan(0, 1500, 3)).toStrictEqual(typed);
      expect(plan(0, 1500, 4)).not.toStrictEqual(typed);
    });
  });

  describe('fitting a window', () => {
    const natural = plan(0, 1500);
    const callsMs = natural.ticks.length * constants.WHEEL_CALL_COST_MS;

    it('counts the call of each tick in the span of a plan', () => {
      expect(wheelSpanMs(natural)).toBeCloseTo(natural.totalMs + callsMs, 6);
    });

    it('keeps the natural plan without a window or with a long one', () => {
      expect(fitWheel(natural, null)).toStrictEqual(natural);
      expect(fitWheel(natural, wheelSpanMs(natural) + 1)).toStrictEqual(
        natural,
      );
    });

    it('compresses the gaps when the gaps and the calls together do not fit', () => {
      const tight = natural.totalMs + callsMs - 1;

      const fitted = fitWheel(natural, tight);

      expect(fitted).not.toStrictEqual(natural);
      expect(wheelSpanMs(fitted ?? natural)).toBeCloseTo(tight, 6);
    });

    it('compresses every gap in proportion to the room the calls leave', () => {
      const room = natural.totalMs / 2;
      const fitted = fitWheel(natural, room + callsMs);

      expect(fitted?.totalMs).toBeCloseTo(room, 6);
      natural.ticks.forEach((tick, index) => {
        expect(fitted?.ticks[index]?.gapMs).toBeCloseTo(tick.gapMs / 2, 6);
        expect(fitted?.ticks[index]?.dy).toBe(tick.dy);
        expect(fitted?.ticks[index]?.isBurstEnd).toBe(tick.isBurstEnd);
      });
    });

    it('keeps the first ticks that fit at the floor when the whole plan does not, ending on a burst', () => {
      const count = natural.ticks.length;
      const room = constants.WHEEL_TICK_FLOOR_MS * (count - 1);

      const fitted = fitWheel(natural, callsMs + room - 1);

      expect(fitted?.ticks.map((tick) => tick.dy)).toStrictEqual(
        natural.ticks.slice(0, count - 1).map((tick) => tick.dy),
      );
      expect(fitted?.ticks.at(-1)?.isBurstEnd).toBe(true);
      expect(wheelSpanMs(fitted ?? natural)).toBeLessThanOrEqual(
        callsMs + room - 1,
      );
      expect(fitWheel(natural, callsMs + room)?.ticks).toHaveLength(count);
    });

    it('keeps as many first ticks as their calls and floor gaps leave room for', () => {
      const call = constants.WHEEL_CALL_COST_MS;
      const floor = constants.WHEEL_TICK_FLOOR_MS;

      const three = fitWheel(natural, 3 * call + 2 * floor);
      const one = fitWheel(natural, call);

      expect(three?.ticks.map((tick) => tick.dy)).toStrictEqual(
        natural.ticks.slice(0, 3).map((tick) => tick.dy),
      );
      expect((three?.totalMs ?? 0) / 2).toBeGreaterThanOrEqual(floor);
      expect(one?.ticks.map((tick) => tick.dy)).toStrictEqual([
        natural.ticks[0]?.dy,
      ]);
    });

    it('gives nothing only when the call of a single tick does not fit', () => {
      expect(fitWheel(natural, constants.WHEEL_CALL_COST_MS - 1)).toBeNull();
      expect(fitWheel(natural, 0)).toBeNull();
    });
  });

  describe('a short scroll', () => {
    const smallScrolls = [50, 80, 100, 150, 180, 200];

    it.each(smallScrolls)(
      'has a plan with no window for %d px, in every seed',
      (distance) => {
        for (const seed of SEEDS) {
          const fitted = fitWheel(plan(0, distance, seed), null);
          expect(fitted).not.toBeNull();
          expect(sum((fitted?.ticks ?? []).map((tick) => tick.dy))).toBe(
            distance,
          );
        }
      },
    );

    it('is one tick of its own size when it is below a notch', () => {
      const fitted = fitWheel(plan(0, 80), null);

      expect(fitted?.ticks.map((tick) => tick.dy)).toStrictEqual([80]);
    });

    it('still gives a single tick a window shorter than its call', () => {
      expect(fitWheel(plan(0, 80), 1)).toStrictEqual(plan(0, 80));
    });

    it('compresses two ticks only down to the floor of their one gap, then keeps the first', () => {
      const two = plan(0, 180);
      const gap = two.ticks[1]?.gapMs ?? 0;
      const callsOfTwo = 2 * constants.WHEEL_CALL_COST_MS;

      const tight = fitWheel(two, callsOfTwo + constants.WHEEL_TICK_FLOOR_MS);
      const tooTight = fitWheel(
        two,
        callsOfTwo + constants.WHEEL_TICK_FLOOR_MS - 1,
      );

      expect(gap).toBeGreaterThan(0);
      expect(tight?.ticks).toHaveLength(2);
      expect(tooTight?.ticks.map((tick) => tick.dy)).toStrictEqual([
        two.ticks[0]?.dy,
      ]);
    });
  });
});
