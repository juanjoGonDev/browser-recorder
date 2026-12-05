import { describe, expect, it } from 'vitest';

import type { WheelRig } from '../../support/wheel-rig.ts';
import {
  APPROACH_ASIDE_MS,
  CHAIN,
  FAR_DEADLINE_MS,
  FRACTIONS,
  GOAL,
  LIST_BOX,
  PROBE_TIMEOUT_MS,
  VISIBLE,
  VISIBLE_READ_MS,
  constants,
  rig,
  sum,
} from '../../support/wheel-rig.ts';

describe('src/script-generation/domain/wheel-prelude.ts', () => {
  describe('lead on an element', () => {
    it('finds the element in its frames, then sends wheel ticks that add up to the distance', async () => {
      const subject = rig();

      await subject.lead();

      expect(subject.log).toContain('probeElement');
      expect(sum(subject.wheels.map((wheel) => wheel.dy))).toBe(900);
      expect(sum(subject.wheels.map((wheel) => wheel.dx))).toBe(0);
      expect(subject.position).toStrictEqual([0, 900]);
      expect(subject.wheels.length).toBeGreaterThan(3);
    });

    it('never sends a tick bigger than what is left', async () => {
      const subject = rig({ start: [0, 340] });
      let remaining = 900 - 340;

      await subject.lead();

      for (const wheel of subject.wheels) {
        expect(wheel.dy).toBeGreaterThan(0);
        expect(wheel.dy).toBeLessThanOrEqual(remaining);
        remaining -= wheel.dy;
      }
      expect(remaining).toBe(0);
    });

    it('moves the pointer onto a clear point mapped onto the box of the element', async () => {
      const subject = rig();

      await subject.lead();

      expect(subject.glides).toHaveLength(1);
      const glide = subject.glides.at(0)?.box;
      const centre = { x: (glide?.x ?? 0) + 1, y: (glide?.y ?? 0) + 1 };
      const candidates = FRACTIONS.map(([fx, fy]) => ({
        x: LIST_BOX.x + fx * LIST_BOX.width,
        y: LIST_BOX.y + fy * LIST_BOX.height,
      }));
      expect(candidates).toContainEqual(centre);
    });

    it('releases the probe in every world and detaches', async () => {
      const subject = rig();

      await subject.lead();

      expect(
        subject.log.filter((entry) => entry.startsWith('releaseWheelProbe')),
      ).toStrictEqual(['releaseWheelProbe@7', 'releaseWheelProbe@8']);
      expect(subject.log.at(-1)).toBe('detach');
    });

    it('releases the probe in every world when no point of the element is clear for the wheel', async () => {
      const subject = rig({ fractions: [] });

      await subject.lead();

      expect(
        subject.log.filter((entry) => entry.startsWith('releaseWheelProbe')),
      ).toStrictEqual(['releaseWheelProbe@7', 'releaseWheelProbe@8']);
    });

    it('releases the probe in every world when a call of the wheel throws', async () => {
      const subject = rig({ throwsAt: 'readWheelPosition' });

      await subject.lead();

      expect(
        subject.log.filter((entry) => entry.startsWith('releaseWheelProbe')),
      ).toStrictEqual(['releaseWheelProbe@7', 'releaseWheelProbe@8']);
    });

    it('releases the probe in a recorded window with no clear point too', async () => {
      const subject = rig({ fractions: [] });

      await subject.lead(CHAIN, GOAL, FAR_DEADLINE_MS);

      expect(
        subject.log.filter((entry) => entry.startsWith('releaseWheelProbe')),
      ).toStrictEqual(['releaseWheelProbe@7', 'releaseWheelProbe@8']);
    });
  });

  describe('lead on the page', () => {
    it('arms the page probe in the main frame and maps its points onto the visible area', async () => {
      const subject = rig({ fractions: [[0.5, 0.5]] });

      await subject.lead([], [0, 700]);

      expect(subject.log).not.toContain('probeElement');
      expect(subject.log.slice(0, 2)).toStrictEqual([
        'armWheelProbe@7',
        'readWheelProbe@7',
      ]);
      const glide = subject.glides.at(0)?.box;
      expect({ x: (glide?.x ?? 0) + 1, y: (glide?.y ?? 0) + 1 }).toStrictEqual({
        x: VISIBLE.width / 2,
        y: VISIBLE.height / 2,
      });
      expect(subject.position).toStrictEqual([0, 700]);
      expect(subject.log.at(-2)).toBe('releaseWheelProbe@7');
    });
  });

  describe('a page probe whose first read throws', () => {
    it('is released at once, in the world it was armed in', async () => {
      const subject = rig({ throwsAt: 'readWheelProbe' });

      await subject.lead([], [0, 700]);

      expect(
        subject.log.filter((entry) => entry.startsWith('releaseWheelProbe')),
      ).toStrictEqual(['releaseWheelProbe@7']);
    });
  });

  describe('when the wheel cannot help', () => {
    it('sends nothing and does not move the pointer when no point is clear', async () => {
      const subject = rig({ fractions: [] });

      await subject.lead();

      expect(subject.wheels).toStrictEqual([]);
      expect(subject.glides).toStrictEqual([]);
      expect(subject.log.at(-1)).toBe('detach');
    });

    it('sends nothing when the pointer cannot be moved there', async () => {
      const subject = rig({ canGlide: false });

      await subject.lead();

      expect(subject.wheels).toStrictEqual([]);
    });

    it.each([50, 80, 100, 180])(
      'wheels a scroll of %i px, however short, in human mode',
      async (distance) => {
        const subject = rig();

        await subject.lead(CHAIN, [0, distance]);

        expect(sum(subject.wheels.map((wheel) => wheel.dy))).toBe(distance);
        expect(subject.wheels.length).toBeGreaterThan(0);
      },
    );

    it('does not move the pointer when the window leaves no room for the ticks', async () => {
      const subject = rig();

      await subject.lead(
        CHAIN,
        GOAL,
        constants.MOVE_FLOOR_MS + constants.WHEEL_SETTLE_RESERVE_MS + 10,
      );

      expect(subject.wheels).toStrictEqual([]);
      expect(subject.glides).toStrictEqual([]);
    });

    it('sends nothing when the box of the element cannot be measured', async () => {
      const subject = rig({ hasBox: false });

      await subject.lead();

      expect(subject.wheels).toStrictEqual([]);
    });

    it('sends nothing when the element is already where it has to be', async () => {
      const subject = rig({ start: [0, 900] });

      await subject.lead();

      expect(subject.wheels).toStrictEqual([]);
      expect(subject.glides).toStrictEqual([]);
    });

    describe('a goal past what the element can scroll', () => {
      const endPx = 500;

      it('sends ticks that add up to the end of the element and no more', async () => {
        const subject = rig({ maxScroll: endPx, maxReach: [0, endPx] });

        await subject.lead(CHAIN, [0, endPx + 400]);

        expect(sum(subject.wheels.map((wheel) => wheel.dy))).toBe(endPx);
        expect(subject.position).toStrictEqual([0, endPx]);
      });

      it('clamps a goal before the start to the start, on each axis', async () => {
        const subject = rig({ start: [150, 200], maxReach: [300, endPx] });

        await subject.lead(CHAIN, [-80, -90]);

        expect(sum(subject.wheels.map((wheel) => wheel.dy))).toBe(-200);
        expect(sum(subject.wheels.map((wheel) => wheel.dx))).toBe(-150);
      });

      it('aims at a negative goal inside a range that runs from minus its extent to zero', async () => {
        const subject = rig({
          start: [-200, 0],
          maxReach: [800, 0],
          minReach: [-800, 0],
        });

        await subject.lead(CHAIN, [-500, 0]);

        expect(sum(subject.wheels.map((wheel) => wheel.dx))).toBe(-300);
      });

      it('clamps a goal past the far end of a negative range to that end', async () => {
        const subject = rig({
          start: [-200, 0],
          maxReach: [800, 0],
          minReach: [-800, 0],
        });

        await subject.lead(CHAIN, [-1200, 0]);

        expect(sum(subject.wheels.map((wheel) => wheel.dx))).toBe(-600);
      });

      it('clamps a positive goal of a negative range to its zero end', async () => {
        const subject = rig({
          start: [-200, 0],
          maxReach: [800, 0],
          minReach: [-800, 0],
        });

        await subject.lead(CHAIN, [300, 0]);

        expect(sum(subject.wheels.map((wheel) => wheel.dx))).toBe(200);
      });

      it('sends nothing when the element is already at its end', async () => {
        const subject = rig({ start: [0, endPx], maxReach: [0, endPx] });

        await subject.lead(CHAIN, [0, endPx + 400]);

        expect(subject.wheels).toStrictEqual([]);
      });

      it('aims at the goal itself when the element does not say how far it goes', async () => {
        const subject = rig();

        await subject.lead(CHAIN, [0, endPx + 400]);

        expect(sum(subject.wheels.map((wheel) => wheel.dy))).toBe(endPx + 400);
      });
    });

    it('stops after a few bursts that make no progress, and does not chain on', async () => {
      const working = rig();
      await working.lead([], [0, 3000]);
      const stuck = rig({ isScrolling: false });

      await stuck.lead([], [0, 3000]);

      expect(stuck.wheels.length).toBeGreaterThan(0);
      expect(stuck.wheels.length).toBeLessThan(working.wheels.length);
      expect(stuck.position).toStrictEqual([0, 0]);
    });

    it('swallows an error of the probe and still releases', async () => {
      const subject = rig({ throwsAt: 'readWheelPosition' });

      await expect(subject.lead()).resolves.toBeUndefined();

      expect(subject.wheels).toStrictEqual([]);
      expect(
        subject.log.filter((entry) => entry.startsWith('releaseWheelProbe'))
          .length,
      ).toBeGreaterThan(0);
    });

    it('swallows an error of the element lookup', async () => {
      const subject = rig({ throwsAt: 'probeElement' });

      await expect(subject.lead()).resolves.toBeUndefined();

      expect(subject.wheels).toStrictEqual([]);
      expect(subject.log.at(-1)).toBe('detach');
    });
  });

  describe('the recorded window', () => {
    it('ends the last tick a settle reserve before the deadline when the natural plan fits, and asks the approach to end before the ticks', async () => {
      const subject = rig();
      const ticksEnd = FAR_DEADLINE_MS - constants.WHEEL_SETTLE_RESERVE_MS;

      await subject.lead(CHAIN, GOAL, FAR_DEADLINE_MS);

      const last = subject.wheels.at(-1);
      expect(last?.at).toBeLessThanOrEqual(ticksEnd);
      expect(last?.at).toBeGreaterThan(ticksEnd - 500);
      expect(subject.glides.at(0)?.deadline).toBeLessThan(ticksEnd);
      expect(subject.position).toStrictEqual([0, 900]);
    });

    it('stops sending ticks once they run past the deadline, leaving the rest to the exact scrollTo', async () => {
      const natural = rig();
      await natural.lead(CHAIN, GOAL, FAR_DEADLINE_MS);
      const deadline = 5000;
      const slow = rig({ wheelCostMs: 400 });

      await slow.lead(CHAIN, GOAL, deadline);

      expect(slow.wheels.length).toBeGreaterThan(0);
      expect(slow.wheels.length).toBeLessThan(natural.wheels.length);
      expect(slow.wheels.at(-1)?.at).toBeLessThanOrEqual(
        deadline - constants.WHEEL_SETTLE_RESERVE_MS,
      );
    });

    it('compresses the ticks into a short window and sends none below the floor', async () => {
      const natural = rig();
      await natural.lead();
      const naturalSpan =
        (natural.wheels.at(-1)?.at ?? 0) - (natural.wheels[0]?.at ?? 0);
      const short = rig();
      await short.lead(
        CHAIN,
        GOAL,
        naturalSpan / 2 +
          constants.WHEEL_SETTLE_RESERVE_MS +
          APPROACH_ASIDE_MS +
          VISIBLE_READ_MS,
      );
      const shortSpan =
        (short.wheels.at(-1)?.at ?? 0) - (short.wheels[0]?.at ?? 0);
      expect(short.wheels.length).toBe(natural.wheels.length);
      expect(shortSpan).toBeLessThan(naturalSpan);

      const none = rig();
      await none.lead(CHAIN, GOAL, constants.WHEEL_SETTLE_RESERVE_MS + 5);
      expect(none.wheels).toStrictEqual([]);
    });

    it('compresses the ticks into a window that keeps the floor of an approach', async () => {
      const natural = rig();
      await natural.lead();
      const spanOf = (subject: WheelRig): number =>
        (subject.wheels.at(-1)?.at ?? 0) - (subject.wheels[0]?.at ?? 0);
      const withApproach = rig();

      await withApproach.lead(
        CHAIN,
        GOAL,
        spanOf(natural) / 2 +
          constants.WHEEL_SETTLE_RESERVE_MS +
          constants.MOVE_FLOOR_MS,
      );

      expect(withApproach.wheels.length).toBe(natural.wheels.length);
      expect(spanOf(withApproach)).toBeLessThan(spanOf(natural));
      expect(withApproach.glides.at(0)?.deadline).not.toBeNull();
    });
  });

  describe('a tick that lands after its call returned', () => {
    const deadlineMs = 5000;

    it.each([20, 40, 70, 90])(
      'ends exactly on the goal in recorded mode when a tick lands %i ms late',
      async (lagMs) => {
        const subject = rig({ landingLagMs: lagMs });

        await subject.lead(CHAIN, GOAL, deadlineMs);
        await subject.wheeling.finish(subject.page, CHAIN, GOAL);

        expect(subject.settled()).toStrictEqual(GOAL);
      },
    );

    it('waits for the last tick to land before the exact scrollTo, also when a tick was dropped at the deadline', async () => {
      const subject = rig({ landingLagMs: 40, wheelCostMs: 400 });

      await subject.lead(CHAIN, GOAL, deadlineMs);
      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.wheels.length).toBeGreaterThan(0);
      expect(subject.settled()).toStrictEqual(GOAL);
    });

    it('ends exactly on the goal in human mode too', async () => {
      const subject = rig({ landingLagMs: 40 });

      await subject.lead();
      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.settled()).toStrictEqual(GOAL);
    });

    it('reads the position back after the scrollTo and applies it again when a late tick moved it', async () => {
      // The last of the nine ticks is sent nine calls before the end of the
      // ticks and lands one millisecond before the deadline, after the last
      // read the settle makes: after the exact scrollTo, before the read-back.
      const lastTick = GOAL[1] / 100 - 1;
      const lagMs =
        constants.WHEEL_SETTLE_RESERVE_MS +
        (lastTick + 1) * constants.WHEEL_CALL_COST_MS -
        1;
      const subject = rig({
        landingLagMs: (index) => (index === lastTick ? lagMs : 0),
      });

      await subject.lead(CHAIN, GOAL, deadlineMs);
      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.finishes.length).toBeGreaterThan(1);
      expect(subject.finishes.length).toBeLessThanOrEqual(2);
      expect(subject.settled()).toStrictEqual(GOAL);
    });

    it('does not read anything back after a scroll that sent no tick', async () => {
      const subject = rig({ fractions: [] });
      await subject.lead(CHAIN, GOAL, deadlineMs);

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.reads).toStrictEqual([]);
      expect(subject.finishes).toHaveLength(1);
    });

    it('applies the exact position once when the read-back agrees', async () => {
      const subject = rig();
      await subject.lead(CHAIN, GOAL, deadlineMs);

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.finishes).toHaveLength(1);
      expect(subject.reads).toHaveLength(1);
    });

    it('reads back only for the scroll that sent ticks, not for the next one', async () => {
      const subject = rig();
      await subject.lead(CHAIN, GOAL, deadlineMs);
      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.reads).toHaveLength(1);
    });

    it('lets the settle wait for the tick to land but never past the deadline plus two polls', async () => {
      const subject = rig({ landingLagMs: 10_000 });

      await subject.lead(CHAIN, GOAL, deadlineMs);

      expect(subject.clock.now()).toBeLessThanOrEqual(
        deadlineMs + constants.WHEEL_POLL_MS * 2,
      );
    });
  });

  describe('the cost of each wheel call in a recorded window', () => {
    const sentOf = (subject: WheelRig): number =>
      sum(subject.wheels.map((wheel) => wheel.dy));
    // A read of the visible area as slow as a loaded host makes it.
    const slowReadMs = 40;

    it.each([2000, 5000, 20_000])(
      'sends every tick, the last one too, when each call takes its usual time (window %i ms)',
      async (deadlineMs) => {
        const subject = rig({ wheelCostMs: constants.WHEEL_CALL_COST_MS });

        await subject.lead(CHAIN, GOAL, deadlineMs);

        expect(sentOf(subject)).toBe(GOAL[1]);
      },
    );

    it('still sends every tick of a compressed plan', async () => {
      const subject = rig({ wheelCostMs: constants.WHEEL_CALL_COST_MS });
      const tightMs =
        constants.WHEEL_SETTLE_RESERVE_MS +
        constants.MOVE_FLOOR_MS +
        9 * (constants.WHEEL_CALL_COST_MS + 12);

      await subject.lead(CHAIN, GOAL, tightMs);

      expect(sentOf(subject)).toBe(GOAL[1]);
    });

    it('still ticks after a slow read of the visible area, which is paid before the fit', async () => {
      const subject = rig({ glideCostMs: slowReadMs });
      const tightMs =
        constants.WHEEL_SETTLE_RESERVE_MS +
        APPROACH_ASIDE_MS +
        slowReadMs +
        9 * (constants.WHEEL_CALL_COST_MS + 12);

      await subject.lead(CHAIN, GOAL, tightMs);

      expect(sentOf(subject)).toBe(GOAL[1]);
    });

    it('starts no approach and sends no tick when the read leaves too little of the window, and the exact scrollTo ends the step', async () => {
      const subject = rig({ glideCostMs: slowReadMs * 3 });
      const tightMs =
        constants.WHEEL_SETTLE_RESERVE_MS +
        APPROACH_ASIDE_MS +
        slowReadMs +
        9 * (constants.WHEEL_CALL_COST_MS + 12);

      await subject.lead(CHAIN, GOAL, tightMs);
      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.glides).toStrictEqual([]);
      expect(subject.wheels).toStrictEqual([]);
      expect(subject.settled()).toStrictEqual(GOAL);
    });

    it('fits the ticks again to what an approach that ran long left, and still sends them all', async () => {
      const tightMs =
        constants.WHEEL_SETTLE_RESERVE_MS +
        APPROACH_ASIDE_MS +
        VISIBLE_READ_MS +
        9 * (constants.WHEEL_CALL_COST_MS + 12) +
        60;
      const spanOf = (subject: WheelRig): number =>
        (subject.wheels.at(-1)?.at ?? 0) - (subject.wheels[0]?.at ?? 0);
      const onTime = rig({ wheelCostMs: constants.WHEEL_CALL_COST_MS });
      const slowApproach = rig({
        wheelCostMs: constants.WHEEL_CALL_COST_MS,
        glideRunMs: 140,
      });

      await onTime.lead(CHAIN, GOAL, tightMs);
      await slowApproach.lead(CHAIN, GOAL, tightMs);

      expect(sentOf(slowApproach)).toBe(GOAL[1]);
      expect(spanOf(slowApproach)).toBeLessThan(spanOf(onTime));
    });

    it('ends the last call before the end of the ticks, so the settle starts in time', async () => {
      const deadlineMs = 5000;
      const subject = rig({ wheelCostMs: constants.WHEEL_CALL_COST_MS });

      await subject.lead(CHAIN, GOAL, deadlineMs);

      const lastCallEnd =
        (subject.wheels.at(-1)?.at ?? 0) + constants.WHEEL_CALL_COST_MS;
      expect(lastCallEnd).toBeLessThanOrEqual(
        deadlineMs - constants.WHEEL_SETTLE_RESERVE_MS,
      );
    });
  });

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
        landingLagMs: landsAfterMs - afterDeadlineMs,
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
      const subject = lateTick(5, 20);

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

  describe('the lookups of the lead', () => {
    it('bounds each lookup by the probe cap and by what is left before the deadline', async () => {
      const roomy = rig();
      await roomy.lead(CHAIN, GOAL, FAR_DEADLINE_MS);
      expect(roomy.lookups).toStrictEqual([
        { call: 'withSession', ms: PROBE_TIMEOUT_MS },
        { call: 'probeElement', ms: PROBE_TIMEOUT_MS },
      ]);

      const tight = rig();
      const leftMs = PROBE_TIMEOUT_MS / 2;
      await tight.lead(CHAIN, GOAL, leftMs);
      expect(tight.lookups).toStrictEqual([
        { call: 'withSession', ms: leftMs },
        { call: 'probeElement', ms: leftMs },
      ]);
    });

    it('bounds the lookups by the probe cap when no deadline limits them', async () => {
      const subject = rig();

      await subject.lead();

      expect(subject.lookups.map((lookup) => lookup.ms)).toStrictEqual([
        PROBE_TIMEOUT_MS,
        PROBE_TIMEOUT_MS,
      ]);
    });

    it('looks up nothing when the window is below the floor of any motion plus the settle reserve', async () => {
      const subject = rig();
      const floorMs =
        constants.MOVE_FLOOR_MS + constants.WHEEL_SETTLE_RESERVE_MS;

      await subject.lead(CHAIN, GOAL, floorMs - 1);

      expect(subject.lookups).toStrictEqual([]);
      expect(subject.wheels).toStrictEqual([]);
    });

    it('looks up when the window is just at the floor', async () => {
      const subject = rig();

      await subject.lead(
        CHAIN,
        GOAL,
        constants.MOVE_FLOOR_MS + constants.WHEEL_SETTLE_RESERVE_MS,
      );

      expect(subject.lookups.length).toBeGreaterThan(0);
    });

    it('ends the lead at once when the replay fails while a lookup is pending', async () => {
      const failure = new Error('blocked');
      const signal = Promise.reject(failure);
      signal.catch(() => undefined);
      const subject = rig({
        isLookupHanging: true,
        isFailed: () => true,
        guard: (promise) => Promise.race([promise, signal]),
      });

      await expect(subject.lead(CHAIN, GOAL, FAR_DEADLINE_MS)).rejects.toBe(
        failure,
      );
    });
  });

  describe('a failure of the replay', () => {
    it('is rethrown and not swallowed', async () => {
      const failure = new Error('blocked');
      let isFailed = false;
      const subject = rig({
        isFailed: () => isFailed,
        guard: (promise) => {
          isFailed = true;
          return promise.then(() => Promise.reject(failure));
        },
      });

      await expect(subject.lead()).rejects.toBe(failure);
    });
  });

  describe('finish', () => {
    it('always ends with the exact scrollTo, even when the lead did nothing', async () => {
      const subject = rig({ fractions: [] });
      await subject.lead();

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.finishes).toStrictEqual([
        { chain: CHAIN, position: GOAL },
      ]);
    });

    it('also ends with it after a full wheel run', async () => {
      const subject = rig();
      await subject.lead();

      await subject.wheeling.finish(subject.page, [], [10, 20]);

      expect(subject.finishes).toStrictEqual([
        { chain: [], position: [10, 20] },
      ]);
    });
  });
});
