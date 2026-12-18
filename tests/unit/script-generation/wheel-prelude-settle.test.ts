import { describe, expect, it } from 'vitest';

import {
  CHAIN,
  GOAL,
  PAST_THE_LANDING_WAIT_MS,
  constants,
  rig,
} from '../../support/wheel-rig.ts';

describe('src/script-generation/domain/wheel-prelude.ts settle', () => {
  describe('the settle of a window that is already over', () => {
    const deadlineMs = 5000;
    const threeNotches: readonly [number, number] = [0, 300];
    const tickCount = 3;

    // Three ticks; the last is due a call's cost before the end of the ticks and
    // its call returns afterDeadlineMs past the deadline. It lands
    // landsAfterMs past the deadline.
    function lateTick(afterDeadlineMs: number, landsAfterMs: number) {
      const sentAt =
        deadlineMs -
        constants.WHEEL_SETTLE_RESERVE_MS -
        tickCount * constants.WHEEL_CALL_COST_MS;
      return rig({
        wheelCostMs: (index) =>
          index === tickCount - 1 ? deadlineMs + afterDeadlineMs - sentAt : 0,
        landingLagMs: (index) =>
          index === tickCount - 1 ? landsAfterMs - afterDeadlineMs : 0,
      });
    }

    it('reads once and does not poll when the last tick returned past the deadline and the margin', async () => {
      const subject = lateTick(constants.LEAD_END_MARGIN_MS * 4, 10_000);

      await subject.lead(CHAIN, threeNotches, deadlineMs);

      expect(subject.clock.now()).toBeGreaterThan(deadlineMs);
      const polls = subject.clock.sleeps.filter(
        (ms) => ms === constants.WHEEL_POLL_MS,
      );
      expect(polls).toStrictEqual([]);
    });

    it('reads once and leaves a late tick to the read-back', async () => {
      const subject = lateTick(5, 5 + PAST_THE_LANDING_WAIT_MS);

      await subject.lead(CHAIN, threeNotches, deadlineMs);
      const polls = subject.clock.sleeps.filter(
        (ms) => ms === constants.WHEEL_POLL_MS,
      );
      await subject.wheeling.finish(subject.page, CHAIN, threeNotches);

      expect(polls).toStrictEqual([]);
      expect(subject.finishes).toHaveLength(2);
      expect(subject.settled()).toStrictEqual(threeNotches);
    });

    it('does not read twice when it would end past the margin', async () => {
      const subject = lateTick(5, constants.LEAD_END_MARGIN_MS * 4);

      await subject.lead(CHAIN, threeNotches, deadlineMs);

      expect(subject.clock.now()).toBeLessThanOrEqual(
        deadlineMs + constants.LEAD_END_MARGIN_MS + constants.WHEEL_POLL_MS,
      );
    });

    it('never ends later than the deadline plus the margin when it still had room to poll', async () => {
      const subject = rig({ landingLagMs: 10_000 });

      await subject.lead(CHAIN, GOAL, deadlineMs);

      expect(subject.clock.now()).toBeLessThanOrEqual(
        deadlineMs + constants.LEAD_END_MARGIN_MS,
      );
    });
  });

  describe('the settle of a position the element cannot reach', () => {
    // The last notch is more than the list can scroll, so the position is
    // stable and short of the one the ticks lead to.
    const reachablePx = GOAL[1] - 20;

    it('stops once the position has been stable for the stable window, long before the settle bound', async () => {
      const subject = rig({ maxScroll: reachablePx });

      await subject.lead();

      expect(subject.position).toStrictEqual([0, reachablePx]);
      const afterTicks = subject.clock.now() - (subject.wheels.at(-1)?.at ?? 0);
      expect(afterTicks).toBeLessThanOrEqual(
        constants.WHEEL_STABLE_MS + constants.WHEEL_POLL_MS * 2,
      );
      expect(afterTicks).toBeLessThan(constants.WHEEL_SETTLE_MAX_MS);
    });

    it('still waits for a tick that lands later than one poll', async () => {
      const lagMs = constants.WHEEL_POLL_MS * 3;
      const subject = rig({ landingLagMs: lagMs });

      await subject.lead();

      expect(subject.position).toStrictEqual(GOAL);
    });

    it('does not stop early inside a recorded window, where the deadline is the bound', async () => {
      const deadlineMs = 5000;
      const subject = rig({ maxScroll: reachablePx });

      await subject.lead(CHAIN, GOAL, deadlineMs);

      const lastTickAt = subject.wheels.at(-1)?.at ?? 0;
      expect(subject.clock.now() - lastTickAt).toBeGreaterThanOrEqual(
        constants.WHEEL_STABLE_MS + constants.WHEEL_POLL_MS * 2,
      );
    });

    it('restarts the stable window every time a late tick moves the element', async () => {
      // The last two ticks land 100 and 200 ms after the last call: each move
      // comes less than the stable window after the one before, but the whole
      // run is longer than the window. The settle must wait for the last one.
      const natural = rig();
      await natural.lead();
      const lastAt = natural.wheels.at(-1)?.at ?? 0;
      const previous = natural.wheels.length - 2;
      const last = natural.wheels.length - 1;
      const steps = constants.WHEEL_STABLE_MS - constants.WHEEL_POLL_MS * 2;
      const subject = rig({
        landingLagMs: (index) => {
          if (index === previous)
            return lastAt + steps - (natural.wheels[previous]?.at ?? 0);
          return index === last ? steps * 2 : 0;
        },
      });

      await subject.lead();

      expect(steps * 2).toBeGreaterThan(constants.WHEEL_STABLE_MS);
      expect(subject.position).toStrictEqual(GOAL);
    });

    it('waits until the position has been stable for the whole window, not for one poll', async () => {
      const lagMs = constants.WHEEL_STABLE_MS - constants.WHEEL_POLL_MS * 2;
      const subject = rig({ landingLagMs: lagMs });

      await subject.lead();

      expect(subject.position).toStrictEqual(GOAL);
    });
  });

  describe('the settle poll', () => {
    it('stops at its bound while the position keeps changing', async () => {
      const subject = rig({ isAlwaysMoving: true, isScrolling: false });

      await subject.lead([], [0, 100]);

      const lastSleepAt = subject.clock.now();
      const bound = constants.WHEEL_SETTLE_MAX_MS + constants.WHEEL_POLL_MS * 2;
      const afterTicks = lastSleepAt - (subject.wheels.at(-1)?.at ?? 0);
      expect(afterTicks).toBeLessThanOrEqual(bound);
    });
  });
});
