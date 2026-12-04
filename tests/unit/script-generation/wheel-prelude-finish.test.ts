import { describe, expect, it } from 'vitest';

import { CHAIN, GOAL, GONE, constants, rig } from '../../support/wheel-rig.ts';

const DEADLINE_MS = 5000;
// The read-back may wait this long for an element that went away: the pause
// before it, plus its own lookup, plus a little slack for the scrollTo.
const GONE_BUDGET_MS =
  constants.WHEEL_READBACK_MS + constants.WHEEL_READBACK_LOOKUP_MS + 10;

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
      // The last tick lands after the exact scrollTo and before the read-back.
      const lastTick = GOAL[1] / 100 - 1;
      const lagMs =
        constants.WHEEL_SETTLE_RESERVE_MS +
        (lastTick + 1) * constants.WHEEL_CALL_COST_MS -
        1;
      const subject = rig({
        landingLagMs: (index) => (index === lastTick ? lagMs : 0),
      });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.finishes).toHaveLength(2);
      expect(subject.log.filter((entry) => entry === 'scrollTo')).toHaveLength(
        1,
      );
      expect(
        subject.lookups.filter((lookup) => lookup.call === 'scrollWithin'),
      ).toContainEqual({
        call: 'scrollWithin',
        ms: constants.WHEEL_READBACK_LOOKUP_MS,
      });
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

    it('keeps it after a scroll that sent no tick', async () => {
      const subject = rig({ isElementGone: true, fractions: [] });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      await expect(
        subject.wheeling.finish(subject.page, CHAIN, GOAL),
      ).rejects.toBe(GONE);
    });
  });
});
