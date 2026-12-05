import { describe, expect, it } from 'vitest';

import {
  CHAIN,
  GOAL,
  GONE,
  PAST_THE_LANDING_WAIT_MS,
  constants,
  rig,
} from '../../support/wheel-rig.ts';

const DEADLINE_MS = 5000;
// The read-back may wait this long for an element that went away: the pause
// before it, plus its own lookup, plus a little slack for the scrollTo.
const GONE_BUDGET_MS =
  constants.WHEEL_READBACK_MS + constants.WHEEL_READBACK_LOOKUP_MS + 10;
// The goal is nine notches away: the ninth tick is the one that reaches it.
const LAST_TICK = GOAL[1] / 100 - 1;
// A tick this late lands after the settle of a recorded window, however long:
// a loaded page applied it only then (macOS CI).
const lateLastTick = (index: number): number =>
  index === LAST_TICK ? DEADLINE_MS : 0;

// Three notches of 100, 100 and 17 px, as in the wheel ticks replay.
const SHORT_GOAL: readonly [number, number] = [0, 217];
// Past the deadline and past the pause of the read-back, well inside the bound
// a settle without a window gives a tick.
const LANDS_AFTER_DEADLINE_MS = 150;
// The call of a tick that returns this long before the deadline leaves no
// room in the window for the next (a loaded host in the headless probe).
const SLOW_CALL_ENDS_BEFORE_DEADLINE_MS = 17;

// The tick with this index lands LANDS_AFTER_DEADLINE_MS past the deadline,
// whenever its call returned: Chromium applied it only then. With isSlow its
// call also returns just before the deadline.
function tickLandingLate(
  index: number,
  isSlow = false,
): ReturnType<typeof rig> {
  const clock = { now: (): number => 0 };
  const subject = rig({
    wheelCostMs: (tick) =>
      isSlow && tick === index
        ? DEADLINE_MS - SLOW_CALL_ENDS_BEFORE_DEADLINE_MS - clock.now()
        : constants.WHEEL_CALL_COST_MS,
    landingLagMs: (tick) =>
      tick === index ? DEADLINE_MS + LANDS_AFTER_DEADLINE_MS - clock.now() : 0,
  });
  clock.now = subject.clock.now;
  return subject;
}

async function measuredFinish(subject: ReturnType<typeof rig>) {
  const before = subject.clock.now();
  await subject.wheeling.finish(subject.page, CHAIN, GOAL);
  return subject.clock.now() - before;
}

describe('src/script-generation/domain/wheel-prelude.ts finish', () => {
  describe('the read-back after a wheel', () => {
    it('looks the element up with a short bound of its own', async () => {
      const subject = rig();
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      const readBacks = subject.lookups.filter(
        (lookup) => lookup.call === 'positionOf',
      );
      expect(readBacks).toStrictEqual([
        { call: 'positionOf', ms: constants.WHEEL_READBACK_LOOKUP_MS },
      ]);
    });

    it('ends within its bound when the page removed the element after the scrollTo', async () => {
      const subject = rig({ isReadBackGone: true });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      const tookMs = await measuredFinish(subject);

      expect(tookMs).toBeLessThanOrEqual(GONE_BUDGET_MS);
      expect(subject.finishes).toHaveLength(1);
    });

    it('rethrows the failure of the replay instead of swallowing it', async () => {
      const failure = new Error('blocked');
      const subject = rig({
        readBackFailure: failure,
        isFailed: () => true,
      });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      await expect(
        subject.wheeling.finish(subject.page, CHAIN, GOAL),
      ).rejects.toBe(failure);
    });

    it('applies it again with the short bound, not the strict one, when a late tick moved the element', async () => {
      // The last tick lands after the finish stopped waiting for it, so after
      // the exact scrollTo and before the read-back. It was still on its way
      // when the settle ended, with the element in the page, so the first
      // scrollTo has the short bound as well.
      const subject = rig({
        landingLagMs: (index) =>
          index === LAST_TICK ? PAST_THE_LANDING_WAIT_MS : 0,
      });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      const short = {
        call: 'scrollWithin',
        ms: constants.WHEEL_READBACK_LOOKUP_MS,
      };
      expect(subject.finishes).toHaveLength(2);
      expect(subject.log).not.toContain('scrollTo');
      expect(
        subject.lookups.filter((lookup) => lookup.call === 'scrollWithin'),
      ).toStrictEqual([short, short]);
    });

    it('answers nothing to correct when the read-back fails for any other reason', async () => {
      const subject = rig({ readBackFailure: new Error('detached') });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.finishes).toHaveLength(1);
    });
  });

  describe('an element that went away once the wheel brought it to its position', () => {
    it('counts the step as done and does not wait for the strict timeout', async () => {
      const subject = rig({ isElementGone: true });
      await subject.lead();

      const tookMs = await measuredFinish(subject);

      expect(tookMs).toBeLessThanOrEqual(GONE_BUDGET_MS);
      expect(subject.log).not.toContain('scrollTo');
    });

    it('counts a recorded step as done too, once the ticks all landed', async () => {
      const subject = rig({
        isElementGone: true,
        wheelCostMs: constants.WHEEL_CALL_COST_MS,
      });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      const tookMs = await measuredFinish(subject);

      expect(tookMs).toBeLessThanOrEqual(GONE_BUDGET_MS);
      expect(subject.log).not.toContain('scrollTo');
    });

    it('counts a recorded step as done when the tick that reached the position landed after the settle', async () => {
      const subject = rig({
        isElementGone: true,
        wheelCostMs: constants.WHEEL_CALL_COST_MS,
        landingLagMs: lateLastTick,
      });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      const tookMs = await measuredFinish(subject);

      expect(tookMs).toBeLessThanOrEqual(GONE_BUDGET_MS);
      expect(subject.log).not.toContain('scrollTo');
    });

    it('does not read the position back of an element that is gone', async () => {
      const subject = rig({ isElementGone: true });
      await subject.lead();

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.lookups.map((lookup) => lookup.call)).not.toContain(
        'positionOf',
      );
    });

    it('still rethrows the failure of the replay', async () => {
      const subject = rig({ isElementGone: true, isFailed: () => true });
      await subject.lead();

      await expect(
        subject.wheeling.finish(subject.page, CHAIN, GOAL),
      ).rejects.toBe(GONE);
    });
  });

  describe('an element that is gone before the wheel brought it to its position', () => {
    it('keeps the strict failure of the plain scrollTo', async () => {
      const subject = rig({ isElementGone: true, isScrolling: false });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      await expect(
        subject.wheeling.finish(subject.page, CHAIN, GOAL),
      ).rejects.toBe(GONE);
      expect(subject.log).toContain('scrollTo');
    });

    it('keeps it when the wheel stopped short of the position', async () => {
      const subject = rig({ isElementGone: true, maxScroll: 500 });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      await expect(
        subject.wheeling.finish(subject.page, CHAIN, GOAL),
      ).rejects.toBe(GONE);
    });

    it('keeps it when the page removed the element while its last tick was on its way', async () => {
      const subject = rig({
        isElementGone: true,
        isTargetConnected: false,
        wheelCostMs: constants.WHEEL_CALL_COST_MS,
        landingLagMs: lateLastTick,
      });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      await expect(
        subject.wheeling.finish(subject.page, CHAIN, GOAL),
      ).rejects.toBe(GONE);
      expect(subject.log).toContain('scrollTo');
    });

    it('counts the step as done when the last tick landed and the page removed the element before the question', async () => {
      // The tick lands after the settle's last read; the page removes the list
      // before the probe is asked whether a tick can still move it on, so that
      // answer is no, although the last place it was seen is the goal.
      const subject = rig({
        isRemovedAtQuestion: true,
        wheelCostMs: constants.WHEEL_CALL_COST_MS,
        landingLagMs: lateLastTick,
      });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.log).not.toContain('scrollTo');
    });

    it('keeps the strict scrollTo when the removed element was last seen short of the goal', async () => {
      const subject = rig({
        isTargetConnected: false,
        wheelCostMs: constants.WHEEL_CALL_COST_MS,
        landingLagMs: lateLastTick,
      });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.log).toContain('scrollTo');
    });

    it('keeps it after a scroll that sent no tick', async () => {
      const subject = rig({ isElementGone: true, fractions: [] });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      await expect(
        subject.wheeling.finish(subject.page, CHAIN, GOAL),
      ).rejects.toBe(GONE);
    });
  });

  describe('a tick the lead left on its way', () => {
    async function replayOf(subject: ReturnType<typeof rig>) {
      await subject.lead(CHAIN, SHORT_GOAL, DEADLINE_MS);
      await subject.wheeling.finish(subject.page, CHAIN, SHORT_GOAL);
    }

    it('ends on the position when the last tick lands after the pause of the read-back', async () => {
      const subject = tickLandingLate(2);

      await replayOf(subject);

      expect(subject.settled()).toStrictEqual([...SHORT_GOAL]);
    });

    it('ends on the position when the window dropped the last tick and the one before it lands that late', async () => {
      const subject = tickLandingLate(1, true);

      await replayOf(subject);

      expect(subject.wheels).toHaveLength(2);
      expect(subject.settled()).toStrictEqual([...SHORT_GOAL]);
    });

    it('waits for a tick that never lands no longer than a settle without a window would', async () => {
      const subject = rig({
        wheelCostMs: constants.WHEEL_CALL_COST_MS,
        landingLagMs: (tick) => (tick === 2 ? Infinity : 0),
      });
      await subject.lead(CHAIN, SHORT_GOAL, DEADLINE_MS);

      const before = subject.clock.now();
      await subject.wheeling.finish(subject.page, CHAIN, SHORT_GOAL);

      expect(subject.clock.now() - before).toBeLessThanOrEqual(
        constants.WHEEL_SETTLE_MAX_MS + constants.WHEEL_READBACK_MS,
      );
    });
  });
});
