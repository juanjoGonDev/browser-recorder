import { describe, expect, it } from 'vitest';

import {
  CHAIN,
  FAR_DEADLINE_MS,
  FRACTIONS,
  GOAL,
  LIST_BOX,
  PROBE_TIMEOUT_MS,
  VISIBLE,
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
        naturalSpan / 2 + constants.WHEEL_SETTLE_RESERVE_MS,
      );
      const shortSpan =
        (short.wheels.at(-1)?.at ?? 0) - (short.wheels[0]?.at ?? 0);
      expect(short.wheels.length).toBe(natural.wheels.length);
      expect(shortSpan).toBeLessThan(naturalSpan);

      const none = rig();
      await none.lead(CHAIN, GOAL, constants.WHEEL_SETTLE_RESERVE_MS + 5);
      expect(none.wheels).toStrictEqual([]);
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
      const lagMs = constants.WHEEL_SETTLE_RESERVE_MS + 20;
      const subject = rig({ landingLagMs: lagMs });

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
