// The ticks of a human wheel scroll, as pure functions: notches in bursts
// with short, eased gaps and a pause between bursts. The last tick is the
// remainder, so the deltas always add up to the distance and no tick goes
// past it. The draws come in as a function. Plain JavaScript inside a string,
// like the rest of the prelude: no backticks and no dollar-brace. Needs the
// input budget prelude (clamp, lerp, fitFactor).
export const wheelPlanPrelude = String.raw`const WHEEL_NOTCH_PX = 100;
const WHEEL_BURST_TICKS_MIN = 2;
const WHEEL_BURST_TICKS_MAX = 6;
const WHEEL_TICK_FAST_MS = 16;
const WHEEL_TICK_SLOW_MS = 60;
const WHEEL_BURST_PAUSE_MIN_MS = 120;
const WHEEL_BURST_PAUSE_MAX_MS = 350;
const WHEEL_MAX_TICKS = 30;
const WHEEL_POLL_MS = 30;
const WHEEL_SETTLE_MAX_MS = 400;
const WHEEL_STABLE_MS = 150;
const WHEEL_SETTLE_RESERVE_MS = 90;
const WHEEL_READBACK_MS = 40;
const WHEEL_READBACK_LOOKUP_MS = 50;
const WHEEL_TICK_FLOOR_MS = 8;
// What one mouse.wheel call takes besides the gap before it: the median of 498
// calls measured in headless Chromium (p90 54 ms).
const WHEEL_CALL_COST_MS = 15;
// How far past its deadline the approach ends: the path fills its window and
// the call of its last move waits about a frame (0 to 25 ms late in 16 wheel
// approaches in headless Chromium), plus the cost of that call, which is
// measured on the runner. The ticks are fitted with it set aside, so the
// approach never takes the time of the ticks it was fitted beside.
const WHEEL_APPROACH_LATE_MS = 25;
// What the approach spends between the fit of the ticks and the fit of its own
// path: planning, and no protocol call, since the visible area is read first.
const WHEEL_APPROACH_PLAN_MS = 5;
// How many protocol calls the wheel makes before the ticks are fitted: the
// position read, the three of the visible area and the box of the target. The
// time they took over this count is the cost of one call on this runner.
const WHEEL_PREPARE_CALLS = 5;
// The side of the small box the pointer is sent to: the wheel only needs the
// pointer over the spot, and the box is what the pointer path aims at.
const WHEEL_SPOT_BOX_PX = 2;
const WHEEL_STALL_BURSTS = 2;
const WHEEL_TICK_JITTER = 0.15;
const WHEEL_TICK_DRAWS = 2;

// The scroll each tick travels, as cumulative amounts so
// that the pieces always add up to the exact distance on each axis.
function wheelTicks(distance) {
  const reach = Math.max(Math.abs(distance.dx), Math.abs(distance.dy));
  const size = Math.max(WHEEL_NOTCH_PX, Math.ceil(reach / WHEEL_MAX_TICKS));
  const count = Math.ceil(reach / size);
  const upTo = (axis, index) => Math.round((axis * Math.min(index * size, reach)) / reach);
  return Array.from({ length: count }, (_, index) => ({
    dx: upTo(distance.dx, index + 1) - upTo(distance.dx, index),
    dy: upTo(distance.dy, index + 1) - upTo(distance.dy, index),
  }));
}

function burstTicks(draw) {
  return WHEEL_BURST_TICKS_MIN + Math.floor(draw * (WHEEL_BURST_TICKS_MAX - WHEEL_BURST_TICKS_MIN + 1));
}

// Slow at the start and the end of a burst, fastest in the middle.
function tickGap(position, length, jitterDraw) {
  const eased = lerp(WHEEL_TICK_SLOW_MS, WHEEL_TICK_FAST_MS, Math.sin((Math.PI * position) / length));
  return eased * (1 + WHEEL_TICK_JITTER * (2 * jitterDraw - 1));
}

// Null for a scroll of no distance. Every tick draws the same number of
// values, so the plan of a scroll never shifts the plans after it.
function planWheel(distance, random) {
  if (distance.dx === 0 && distance.dy === 0) return null;
  const ticks = [];
  let burstLength = 0;
  let inBurst = 0;
  for (const delta of wheelTicks(distance)) {
    const draws = Array.from({ length: WHEEL_TICK_DRAWS }, () => random());
    const isNewBurst = inBurst === burstLength;
    if (isNewBurst) {
      burstLength = burstTicks(draws[0]);
      inBurst = 0;
    }
    inBurst += 1;
    const pause = lerp(WHEEL_BURST_PAUSE_MIN_MS, WHEEL_BURST_PAUSE_MAX_MS, draws[1]);
    const gapMs = ticks.length === 0 ? 0 : isNewBurst ? pause : tickGap(inBurst - 1, burstLength, draws[1]);
    ticks.push({ dx: delta.dx, dy: delta.dy, gapMs, isBurstEnd: inBurst === burstLength });
  }
  ticks[ticks.length - 1].isBurstEnd = true;
  return { ticks, totalMs: ticks.reduce((sum, tick) => sum + tick.gapMs, 0) };
}

// How long a plan takes once the call of every tick is counted.
function wheelSpanMs(plan) {
  return plan.totalMs + plan.ticks.length * WHEEL_CALL_COST_MS;
}

// The first ticks of a plan whose calls, and gaps at the floor between them,
// fit a window; the last one kept ends a burst, as the last tick of a plan
// does. A natural plan, a plan without a window and a single tick are kept
// whole. Null when not even the call of one tick fits.
function fittingTicks(plan, windowMs) {
  if (windowMs === null || windowMs === undefined || plan.ticks.length === 1 || wheelSpanMs(plan) <= windowMs) return plan;
  const count = Math.min(plan.ticks.length, Math.floor((windowMs + WHEEL_TICK_FLOOR_MS) / (WHEEL_CALL_COST_MS + WHEEL_TICK_FLOOR_MS)));
  if (count < 1) return null;
  if (count === plan.ticks.length) return plan;
  const ticks = plan.ticks.slice(0, count);
  ticks[count - 1] = { ...ticks[count - 1], isBurstEnd: true };
  return { ticks, totalMs: ticks.reduce((sum, tick) => sum + tick.gapMs, 0) };
}

// A window that is too short shrinks every gap in proportion, after the call
// of every tick took its share. One that would leave a gap less than the floor
// keeps the first ticks that fit instead: a short window still wheels part of
// the way, and the exact scrollTo that closes the step does the rest. The
// floor is for compressed gaps only and counts the gaps between ticks: a
// natural plan is always kept, and a single tick has no gap to compress.
function fitWheel(plan, windowMs) {
  const kept = fittingTicks(plan, windowMs);
  if (kept === null) return null;
  const callsMs = kept.ticks.length * WHEEL_CALL_COST_MS;
  const gapsWindowMs = windowMs === null || windowMs === undefined ? null : windowMs - callsMs;
  const factor = fitFactor(kept.totalMs, gapsWindowMs);
  if (factor === 1 || kept.ticks.length === 1) return kept;
  const ticks = kept.ticks.map((tick) => ({ ...tick, gapMs: tick.gapMs * factor }));
  return { ticks, totalMs: kept.totalMs * factor };
}
`;
