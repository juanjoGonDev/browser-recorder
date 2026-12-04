// The time budget shared by the input plans of a generated script: the floors
// below which simulated motion gives way to the instant action, the margins
// that keep it clear of the next step, and the bounds on every wait it makes.
// Plain JavaScript inside a string, like the rest of the prelude: no backticks
// and no dollar-brace.
export const inputBudgetPrelude = String.raw`const LEAD_END_MARGIN_MS = 25;
const MOVE_FLOOR_MS = 60;
const STEP_FLOOR_MS = 8;
const BOX_TIMEOUT_MS = 1000;
const TRIAL_TIMEOUT_MS = 250;
const PROBE_TIMEOUT_MS = 500;
const CARRY_END_MARGIN_MS = 50;

// How much of a natural duration fits a window: all of it when there is no
// window or it is long enough, otherwise the share that does.
function fitFactor(naturalMs, windowMs) {
  if (windowMs === null || windowMs === undefined || naturalMs <= windowMs) return 1;
  return Math.max(windowMs, 0) / naturalMs;
}

// A wait of a lead is bounded by its own cap and by what is left before the
// deadline, and never below one millisecond (zero would mean no timeout).
function boundedMs(capMs, deadline, now) {
  if (deadline === null) return capMs;
  return Math.max(1, Math.min(capMs, deadline - now()));
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

function lerp(low, high, share) {
  return low + (high - low) * share;
}
`;
