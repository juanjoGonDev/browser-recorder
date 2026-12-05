// The rhythm of human typing, as pure functions: skewed key intervals, bursts
// with short breaks, longer pauses after a space or punctuation. The draws
// come in as a function and never depend on the characters. Plain JavaScript
// inside a string, like the rest of the prelude: no backticks and no
// dollar-brace. Needs the input budget prelude (clamp, lerp, fitFactor).
export const typingRhythmPrelude = String.raw`const KEY_MEDIAN_MS = 120;
const KEY_SIGMA = 0.4;
const KEY_MIN_MS = 40;
const KEY_MAX_MS = 450;
const KEY_HOLD_MIN_MS = 30;
const KEY_HOLD_MAX_MS = 90;
const BURST_KEYS_MIN = 3;
const BURST_KEYS_MAX = 8;
const BURST_SPEEDUP = 0.75;
const BURST_BREAK_MIN_MS = 150;
const BURST_BREAK_MAX_MS = 450;
const SPACE_PAUSE_MIN_MS = 40;
const SPACE_PAUSE_MAX_MS = 160;
const PUNCTUATION_PAUSE_MIN_MS = 150;
const PUNCTUATION_PAUSE_MAX_MS = 400;
const FIRST_KEY_DELAY_MIN_MS = 100;
const FIRST_KEY_DELAY_MAX_MS = 250;
const KEY_FLOOR_MS = 15;
const KEY_OVERHEAD_MS = 8;
const KEY_TIMEOUT_MS = 1000;
const KEY_DRAWS = 5;
const PUNCTUATION_PATTERN = /^[.,;:!?]$/u;
const LINE_BREAK_KEY = '\n';
const LINE_BREAK_CHORD = 'Shift+Enter';
const LINE_BREAK_PATTERN = /\r\n?/gu;

// Box-Muller: two uniform draws make one normal value.
function gaussian(first, second) {
  return Math.sqrt(-2 * Math.log(1 - first)) * Math.cos(2 * Math.PI * second);
}

function burstLength(draw) {
  return BURST_KEYS_MIN + Math.floor(draw * (BURST_KEYS_MAX - BURST_KEYS_MIN + 1));
}

function pauseAfter(previous, draw) {
  if (previous === ' ') return lerp(SPACE_PAUSE_MIN_MS, SPACE_PAUSE_MAX_MS, draw);
  if (PUNCTUATION_PATTERN.test(previous)) return lerp(PUNCTUATION_PAUSE_MIN_MS, PUNCTUATION_PAUSE_MAX_MS, draw);
  return 0;
}

// The wait before one key: a log-normal interval, faster inside a burst,
// plus the break between bursts or the pause a space or punctuation earns.
function gapBefore(draws, previous, burst) {
  const interval = clamp(KEY_MEDIAN_MS * Math.exp(KEY_SIGMA * gaussian(draws[0], draws[1])), KEY_MIN_MS, KEY_MAX_MS);
  const base = interval * BURST_SPEEDUP;
  if (burst.left === 0) {
    burst.left = burstLength(draws[3]);
    return base + lerp(BURST_BREAK_MIN_MS, BURST_BREAK_MAX_MS, draws[4]);
  }
  return base + pauseAfter(previous, draws[4]);
}

// A line break is one key whatever it was recorded as: a field normalizes
// CRLF and CR to LF, so the person pressed the key once.
// A fixed number of draws per key, so the plan of a value never shifts the
// values of the plans after it. The first key waits for the click-in to settle.
function planTyping(value, random) {
  const firstDelay = lerp(FIRST_KEY_DELAY_MIN_MS, FIRST_KEY_DELAY_MAX_MS, random());
  const burst = { left: 0 };
  const keys = [];
  let previous = '';
  for (const key of Array.from(value.replace(LINE_BREAK_PATTERN, '\n'))) {
    const draws = Array.from({ length: KEY_DRAWS }, () => random());
    const isFirst = keys.length === 0;
    if (isFirst) burst.left = burstLength(draws[3]);
    const gapMs = isFirst ? firstDelay : gapBefore(draws, previous, burst);
    burst.left -= 1;
    keys.push({ key, gapMs, holdMs: lerp(KEY_HOLD_MIN_MS, KEY_HOLD_MAX_MS, draws[2]) });
    previous = key;
  }
  const totalMs = keys.reduce((sum, item) => sum + item.gapMs + item.holdMs + KEY_OVERHEAD_MS, 0);
  return { keys, totalMs };
}

// A window that is too short slows nothing down: every gap and hold shrinks
// in proportion. The per-key overhead is what a key call takes besides its
// hold, so it does not shrink: the rest is fitted into the window without it.
// One that leaves a key less than the floor gives nothing, and the field is
// filled at once instead.
function fitTyping(plan, windowMs) {
  if (plan.keys.length === 0) return plan;
  const overheadMs = plan.keys.length * KEY_OVERHEAD_MS;
  const rhythmMs = plan.totalMs - overheadMs;
  const factor = fitFactor(rhythmMs, windowMs === null || windowMs === undefined ? null : windowMs - overheadMs);
  if ((rhythmMs * factor) / plan.keys.length < KEY_FLOOR_MS) return null;
  if (factor === 1) return plan;
  const keys = plan.keys.map((item) => ({ key: item.key, gapMs: item.gapMs * factor, holdMs: item.holdMs * factor }));
  return { keys, totalMs: rhythmMs * factor + overheadMs };
}
`;
