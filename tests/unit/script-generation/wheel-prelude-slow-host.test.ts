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
// What a real approach measured: the visible area reads in 1 to 3 ms, and the
// path ends up to 25 ms past its deadline, because the call of its last move
// waits about a frame (16 wheel approaches in headless Chromium).
const QUICK_READ_MS = 2;
const LAST_MOVE_LATE_MS = 25;
// More than any fixed reserve for the read: a starved host.
const SLOW_READ_MS = 120;
// What a window holds beyond the read, the floor of a motion, the late end of
// the path and the ticks at their floor.
const SPARE_MS = 10;

const sentOf = (subject: WheelRig): number =>
  sum(subject.wheels.map((wheel) => wheel.dy));

function slowHost(readMs: number): WheelRig {
  return rig({
    wheelCostMs: plan.WHEEL_CALL_COST_MS,
    glideCostMs: readMs,
    glideLateMs: LAST_MOVE_LATE_MS,
  });
}

// The shortest window in which the read, an approach and the ticks all fit.
function holdingWindow(readMs: number): number {
  return (
    constants.WHEEL_SETTLE_RESERVE_MS +
    readMs +
    constants.MOVE_FLOOR_MS +
    LAST_MOVE_LATE_MS +
    TICKS_FLOOR_MS +
    SPARE_MS
  );
}

describe('src/script-generation/domain/wheel-prelude.ts on a slow host', () => {
  it('sends every tick when the approach ends one move call past its deadline', async () => {
    const subject = slowHost(QUICK_READ_MS);

    await subject.lead(CHAIN, GOAL, holdingWindow(QUICK_READ_MS) + 10);

    expect(subject.glides).toHaveLength(1);
    expect(sentOf(subject)).toBe(GOAL[1]);
  });

  it('sends every tick after a read slower than any fixed reserve when the window still holds them', async () => {
    const subject = slowHost(SLOW_READ_MS);

    await subject.lead(CHAIN, GOAL, holdingWindow(SLOW_READ_MS));

    expect(sentOf(subject)).toBe(GOAL[1]);
  });

  it('never moves the pointer for a wheel that then sends no tick', async () => {
    const futile: number[] = [];
    for (let windowMs = 200; windowMs <= 600; windowMs += 5) {
      const subject = slowHost(QUICK_READ_MS);
      await subject.lead(CHAIN, GOAL, windowMs);
      if (subject.glides.length > 0 && subject.wheels.length === 0)
        futile.push(windowMs);
    }

    expect(futile).toStrictEqual([]);
  });
});
