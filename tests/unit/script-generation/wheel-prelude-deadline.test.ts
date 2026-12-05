import { describe, expect, it } from 'vitest';

import {
  APPROACH_ASIDE_MS,
  CHAIN,
  GOAL,
  VISIBLE_READ_MS,
  constants,
  rig,
} from '../../support/wheel-rig.ts';

const DEADLINE_MS = 5000;
const LONG_TASK_MS = 150;
// A long task of the page starts this long before the deadline and the next
// one does not start before the lead is over.
const BUSY_FROM_MS = DEADLINE_MS - 60;
const END_MS = DEADLINE_MS + constants.LEAD_END_MARGIN_MS;
const HANG_CHECK_MS = 300;

const busyReads = (_index: number, startMs: number): number =>
  startMs >= BUSY_FROM_MS ? LONG_TASK_MS : 0;

const THREE_NOTCHES: readonly [number, number] = [0, 300];
const TICK_COUNT = 3;

// Three ticks; the last call returns returnsAtMs from the deadline (negative is
// before it) and the tick never lands, so the settle has to keep polling.
function lastCallEnding(returnsAtMs: number, readCost = busyReads) {
  const sentAt =
    DEADLINE_MS -
    constants.WHEEL_SETTLE_RESERVE_MS -
    TICK_COUNT * constants.WHEEL_CALL_COST_MS;
  return rig({
    isConcurrent: true,
    readCostMs: readCost,
    landingLagMs: Infinity,
    wheelCostMs: (index) =>
      index === TICK_COUNT - 1 ? DEADLINE_MS + returnsAtMs - sentAt : 0,
  });
}

// A lead that never ends makes the test hang; this turns it into a failure.
async function endOf(
  subject: ReturnType<typeof rig>,
  goal: readonly [number, number] = GOAL,
): Promise<number | 'hung'> {
  const lead = subject.lead(CHAIN, goal, DEADLINE_MS).then(() => 'ended');
  const hung = new Promise<string>((resolve) =>
    setTimeout(() => {
      resolve('hung');
    }, HANG_CHECK_MS),
  );
  return (await Promise.race([lead, hung])) === 'hung'
    ? 'hung'
    : subject.clock.now();
}

const NOTCH_PX = 100;
const GOAL_TICKS = GOAL[1] / NOTCH_PX;

// Every read after the last tick of the goal waits for a long task.
function busyAfterTicks(extra: Parameters<typeof rig>[0] = {}) {
  const holder: { subject: ReturnType<typeof rig> | null } = { subject: null };
  const subject = rig({
    ...extra,
    isConcurrent: true,
    readCostMs: () =>
      (holder.subject?.wheels.length ?? 0) >= GOAL_TICKS ? LONG_TASK_MS : 0,
  });
  holder.subject = subject;
  return subject;
}

describe('src/script-generation/domain/wheel-prelude.ts bounded by the deadline', () => {
  describe('the end of a recorded lead', () => {
    it('ends by the deadline plus the margin when a poll inside the margin waits for a long task', async () => {
      const subject = lastCallEnding(-20, (_index, startMs) =>
        startMs >= DEADLINE_MS - 5 ? LONG_TASK_MS : 0,
      );

      const endedAt = await endOf(subject, THREE_NOTCHES);

      expect(endedAt).toBeLessThanOrEqual(END_MS);
    });

    it('ends by the deadline plus the margin when the read after a late last tick waits for a long task', async () => {
      const subject = lastCallEnding(5);

      const endedAt = await endOf(subject, THREE_NOTCHES);

      expect(endedAt).toBeLessThanOrEqual(END_MS);
    });

    it('ends by the deadline plus the margin when releasing the probe takes a long task', async () => {
      const subject = rig({
        isConcurrent: true,
        releaseCostMs: LONG_TASK_MS,
      });

      const endedAt = await endOf(subject);

      expect(endedAt).toBeLessThanOrEqual(END_MS);
    });

    it('ends by the deadline plus the margin when the session never detaches', async () => {
      const subject = rig({ isConcurrent: true, detachCostMs: Infinity });

      const endedAt = await endOf(subject);

      expect(endedAt).toBeLessThanOrEqual(END_MS);
    });

    it('does not cut a lead short that ends in time', async () => {
      const subject = rig({ isConcurrent: true, releaseCostMs: 2 });

      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      expect(subject.log.at(-1)).toBe('detach');
    });
  });

  describe('the single tick of a short scroll on a busy page', () => {
    // The window holds the read of the visible area, an approach and one tick,
    // nothing more.
    const tightMs =
      APPROACH_ASIDE_MS +
      constants.WHEEL_SETTLE_RESERVE_MS +
      VISIBLE_READ_MS +
      20;
    const shortScroll: readonly [number, number] = [0, 80];

    it('is sent although a read of the position would wait for a long task', async () => {
      // The position was read when the lead started; reading it again on a
      // busy page would use up the time the tick is due in.
      const subject = rig({
        isConcurrent: true,
        readCostMs: (index) => (index === 1 ? LONG_TASK_MS : 0),
      });

      await subject.lead(CHAIN, shortScroll, tightMs);

      expect(subject.wheels).toHaveLength(1);
    });

    it('is sent when no read waits', async () => {
      const subject = rig({ isConcurrent: true });

      await subject.lead(CHAIN, shortScroll, tightMs);

      expect(subject.wheels).toHaveLength(1);
    });
  });

  describe('a lead that is not bounded', () => {
    it('waits for the release and the detach in human mode', async () => {
      const subject = rig({
        isConcurrent: true,
        releaseCostMs: LONG_TASK_MS,
        detachCostMs: LONG_TASK_MS,
      });

      await subject.lead(CHAIN, GOAL, null);

      expect(subject.log.at(-1)).toBe('detach');
      expect(subject.clock.now()).toBeGreaterThanOrEqual(LONG_TASK_MS * 2);
    });
  });

  describe('what a lead that was cut short leaves running', () => {
    it('does not hand its late findings to the next finish', async () => {
      // The settle's first read waits for a long task, so the lead is cut
      // short while the settle still has to find the element at its goal.
      const subject = busyAfterTicks();
      const finish = (): Promise<void> =>
        subject.run(subject.wheeling.finish(subject.page, CHAIN, GOAL));
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);
      await finish();

      await subject.run(subject.clock.sleep(LONG_TASK_MS * 4));
      await finish();

      expect(
        subject.log.filter((entry) => entry === 'scrollWithin'),
      ).toStrictEqual([]);
    });

    it('reads the position back when the lead was cut while its first tick was still in flight', async () => {
      // A tick that was sent may land at any moment, so the finish cannot
      // assume that nothing moved the element after the exact scrollTo.
      const subject = rig({
        isConcurrent: true,
        wheelCostMs: (index) => (index === 0 ? DEADLINE_MS * 2 : 0),
      });
      await subject.lead(CHAIN, GOAL, DEADLINE_MS);

      await subject.run(subject.wheeling.finish(subject.page, CHAIN, GOAL));

      expect(subject.reads).toHaveLength(1);
    });

    it('swallows the failure of work nobody waits for any more', async () => {
      const subject = busyAfterTicks({
        readFailure: new Error('the page went away'),
      });

      await expect(
        subject.lead(CHAIN, GOAL, DEADLINE_MS),
      ).resolves.toBeUndefined();
      await subject.run(subject.clock.sleep(LONG_TASK_MS * 4));
    });
  });
});
