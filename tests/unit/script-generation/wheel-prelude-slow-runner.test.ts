import { describe, expect, it } from 'vitest';

import { loadWheelPlanPrelude } from '../../support/load-input-preludes.ts';
import type { WheelRig } from '../../support/wheel-rig.ts';
import { CHAIN, GOAL, constants, rig, sum } from '../../support/wheel-rig.ts';

const plan = loadWheelPlanPrelude().constants;

// The goal is nine notches away: nine calls and eight gaps at their floor are
// the shortest the ticks can be.
const TICK_COUNT = 9;
const TICKS_FLOOR_MS =
  TICK_COUNT * plan.WHEEL_CALL_COST_MS +
  (TICK_COUNT - 1) * plan.WHEEL_TICK_FLOOR_MS;
const QUICK_READ_MS = 2;
const LAST_MOVE_LATE_MS = 25;
// Planning the path on a cold CPU of a loaded runner (garbage collection,
// first run of the code): well above the 5 ms the approach used to leave.
const COLD_PLAN_MS = 20;
const VERY_COLD_PLAN_MS = 45;
const SPARE_MS = 10;
const SWEEP_FROM_MS = 200;
const SWEEP_TO_MS = 700;
const SWEEP_STEP_MS = 5;

const sentOf = (subject: WheelRig): number =>
  sum(subject.wheels.map((wheel) => wheel.dy));

function coldHost(planMs: number): WheelRig {
  return rig({
    wheelCostMs: plan.WHEEL_CALL_COST_MS,
    glideCostMs: QUICK_READ_MS,
    glideLateMs: LAST_MOVE_LATE_MS,
    glidePlanMs: planMs,
  });
}

// The shortest window in which the read, a path of the floor length and the
// ticks at their floor all fit on a host with the quick read.
const HOLDING_WINDOW_MS =
  constants.WHEEL_SETTLE_RESERVE_MS +
  QUICK_READ_MS +
  constants.MOVE_FLOOR_MS +
  constants.WHEEL_APPROACH_PLAN_MS +
  LAST_MOVE_LATE_MS +
  TICKS_FLOOR_MS +
  SPARE_MS;

describe('src/script-generation/domain/wheel-prelude.ts on a slow runner', () => {
  describe('when planning the path takes longer than the approach reserve', () => {
    it.each([COLD_PLAN_MS, VERY_COLD_PLAN_MS])(
      'sends every tick when planning takes %i ms and the window holds the floor of the approach',
      async (planMs) => {
        const subject = coldHost(planMs);

        await subject.lead(CHAIN, GOAL, HOLDING_WINDOW_MS);

        expect(sentOf(subject)).toBe(GOAL[1]);
      },
    );

    it('sends a tick in every window that holds the ticks and the floor of the approach', async () => {
      const silent: number[] = [];
      for (
        let windowMs = HOLDING_WINDOW_MS;
        windowMs <= SWEEP_TO_MS;
        windowMs += SWEEP_STEP_MS
      ) {
        const subject = coldHost(COLD_PLAN_MS);
        await subject.lead(CHAIN, GOAL, windowMs);
        if (subject.wheels.length === 0) silent.push(windowMs);
      }

      expect(silent).toStrictEqual([]);
    });

    it('never moves the pointer for a wheel that then sends no tick when planning is as quick as it was measured', async () => {
      const futile: number[] = [];
      for (
        let windowMs = SWEEP_FROM_MS;
        windowMs <= SWEEP_TO_MS;
        windowMs += SWEEP_STEP_MS
      ) {
        const subject = coldHost(0);
        await subject.lead(CHAIN, GOAL, windowMs);
        const hasMoved = subject.glides.length + subject.jumps.length > 0;
        if (hasMoved && subject.wheels.length === 0) futile.push(windowMs);
      }

      expect(futile).toStrictEqual([]);
    });
  });

  describe('when the window holds the ticks but not the floor of the approach', () => {
    const jumpCostMs = plan.WHEEL_CALL_COST_MS;
    // The jump keeps aside its call and the frame its move waits, like the
    // late end of a path.
    const jumpAsideMs = jumpCostMs + constants.WHEEL_APPROACH_LATE_MS;
    const tightWindowMs =
      constants.WHEEL_SETTLE_RESERVE_MS +
      QUICK_READ_MS +
      jumpAsideMs +
      TICKS_FLOOR_MS +
      SPARE_MS;

    it('jumps the pointer to the spot and still sends the ticks', async () => {
      const subject = coldHost(0);

      await subject.lead(CHAIN, GOAL, tightWindowMs);

      expect(subject.jumps).toHaveLength(1);
      expect(sentOf(subject)).toBe(GOAL[1]);
    });
  });

  describe('when the window holds only some of the ticks', () => {
    const jumpAsideMs =
      plan.WHEEL_CALL_COST_MS + constants.WHEEL_APPROACH_LATE_MS;
    const ticksFloorMs = (count: number): number =>
      count * plan.WHEEL_CALL_COST_MS + (count - 1) * plan.WHEEL_TICK_FLOOR_MS;
    const windowFor = (count: number): number =>
      constants.WHEEL_SETTLE_RESERVE_MS +
      QUICK_READ_MS +
      jumpAsideMs +
      ticksFloorMs(count) +
      SPARE_MS;

    async function freeTicks(): Promise<number[]> {
      const free = rig({ wheelCostMs: plan.WHEEL_CALL_COST_MS });
      await free.lead(CHAIN, GOAL, null);
      return free.wheels.map((wheel) => wheel.dy);
    }

    it.each([3, 6])(
      'jumps and sends the first %i ticks of the plan, none past the end of the ticks',
      async (count) => {
        const windowMs = windowFor(count);
        const subject = coldHost(0);

        await subject.lead(CHAIN, GOAL, windowMs);

        const ticksEnd = windowMs - constants.WHEEL_SETTLE_RESERVE_MS;
        expect({
          jumps: subject.jumps.length,
          ticks: subject.wheels.map((wheel) => wheel.dy),
          late: subject.wheels.filter((wheel) => wheel.at > ticksEnd),
        }).toStrictEqual({
          jumps: 1,
          ticks: (await freeTicks()).slice(0, count),
          late: [],
        });
      },
    );

    it('still ends exactly on the goal once the scroll is finished', async () => {
      const subject = coldHost(0);

      await subject.lead(CHAIN, GOAL, windowFor(3));
      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.position).toStrictEqual(GOAL);
    });

    it('sends nothing, and moves nothing, when not even one tick fits', async () => {
      const subject = coldHost(0);

      await subject.lead(CHAIN, GOAL, windowFor(1) - 2 * SPARE_MS);

      expect({
        wheels: subject.wheels.length,
        glides: subject.glides.length,
        jumps: subject.jumps.length,
      }).toStrictEqual({ wheels: 0, glides: 0, jumps: 0 });
    });
  });

  describe('when the move to the spot ends later than what was kept aside for it', () => {
    // The move call of a loaded runner waits a frame or two more than its
    // share: a jump took 55 ms where 29 ms were kept aside (headless Chromium
    // probe on a loaded host).
    const overrunsMs = [20, 40];

    function lateMover(overrunMs: number): WheelRig {
      return rig({
        wheelCostMs: plan.WHEEL_CALL_COST_MS,
        glideCostMs: QUICK_READ_MS,
        glideLateMs: LAST_MOVE_LATE_MS + overrunMs,
        jumpCostMs: plan.WHEEL_CALL_COST_MS + overrunMs,
      });
    }

    it.each(overrunsMs)(
      'still sends a tick in every window where the pointer moved, and none past the end of the ticks (%i ms over)',
      async (overrunMs) => {
        const futile: number[] = [];
        const late: number[] = [];
        for (
          let windowMs = SWEEP_FROM_MS;
          windowMs <= SWEEP_TO_MS;
          windowMs += SWEEP_STEP_MS
        ) {
          const subject = lateMover(overrunMs);
          await subject.lead(CHAIN, GOAL, windowMs);
          const hasMoved = subject.glides.length + subject.jumps.length > 0;
          if (hasMoved && subject.wheels.length === 0) futile.push(windowMs);
          const ticksEnd = windowMs - constants.WHEEL_SETTLE_RESERVE_MS;
          if (subject.wheels.some((wheel) => wheel.at > ticksEnd))
            late.push(windowMs);
        }

        expect({ futile, late }).toStrictEqual({ futile: [], late: [] });
      },
    );
  });

  describe('when the protocol calls are slow', () => {
    const readMs = 40;
    const callMs = readMs / constants.WHEEL_PREPARE_CALLS;

    async function naturalSpanMs(): Promise<number> {
      const free = rig({ wheelCostMs: plan.WHEEL_CALL_COST_MS });
      await free.lead(CHAIN, GOAL, null);
      const gapsMs = (free.wheels.at(-1)?.at ?? 0) - (free.wheels[0]?.at ?? 0);
      return gapsMs + free.wheels.length * plan.WHEEL_CALL_COST_MS;
    }

    it('keeps the late end of the path out of the ticks it was fitted beside, as measured', async () => {
      const spanMs = await naturalSpanMs();
      const lateMs = constants.WHEEL_APPROACH_LATE_MS + callMs;
      const subject = rig({
        wheelCostMs: plan.WHEEL_CALL_COST_MS,
        glideCostMs: readMs,
        glideLateMs: lateMs,
      });
      const windowMs =
        constants.WHEEL_SETTLE_RESERVE_MS +
        readMs +
        constants.MOVE_FLOOR_MS +
        constants.WHEEL_APPROACH_PLAN_MS +
        lateMs +
        spanMs +
        1;

      await subject.lead(CHAIN, GOAL, windowMs);

      const free = rig({ wheelCostMs: plan.WHEEL_CALL_COST_MS });
      await free.lead(CHAIN, GOAL, null);
      const natural = (free.wheels.at(-1)?.at ?? 0) - (free.wheels[0]?.at ?? 0);
      const kept =
        (subject.wheels.at(-1)?.at ?? 0) - (subject.wheels[0]?.at ?? 0);
      expect(kept).toBeGreaterThanOrEqual(natural - 1);
      expect(sentOf(subject)).toBe(GOAL[1]);
    });
  });
});
