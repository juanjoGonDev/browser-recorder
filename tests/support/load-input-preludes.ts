import { inputBudgetPrelude } from '../../src/script-generation/domain/input-budget-prelude.ts';
import { wheelPlanPrelude } from '../../src/script-generation/domain/wheel-plan-prelude.ts';
import { typingRhythmPrelude } from '../../src/script-generation/domain/typing-rhythm-prelude.ts';
import { pointerPathPrelude } from '../../src/script-generation/domain/pointer-path-prelude.ts';

export type Random = () => number;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Visible {
  readonly width: number;
  readonly height: number;
}

export interface PathSpec {
  readonly start: Point | null;
  readonly box: Box;
  readonly visible: Visible;
  readonly canOvershoot: boolean;
  readonly slowdown: number;
}

export interface PathPlan {
  readonly start: Point;
  readonly target: Point;
  /** Where the straight last stretch to the target begins. */
  readonly entry: Point;
  readonly moves: readonly Point[];
  readonly durationMs: number;
  readonly stepMs: number;
}

type PathConstant =
  | 'PATH_DRAWS'
  | 'PATH_PX_PER_STEP'
  | 'PATH_MIN_STEPS'
  | 'PATH_MAX_STEPS'
  | 'EDGE_GUARD_PX'
  | 'OVERSHOOT_MIN_DISTANCE_PX'
  | 'OVERSHOOT_MIN_PX'
  | 'CORRECTION_STEPS'
  | 'INNER_MARGIN_RATIO'
  | 'MOVE_MIN_MS'
  | 'MOVE_MAX_MS'
  | 'MOVE_FLOOR_MS'
  | 'STEP_FLOOR_MS'
  | 'DRAG_SLOWDOWN'
  | 'FINAL_APPROACH_MAX_PX';

type TypingConstant =
  | 'KEY_FLOOR_MS'
  | 'KEY_OVERHEAD_MS'
  | 'KEY_MIN_MS'
  | 'BURST_SPEEDUP'
  | 'KEY_HOLD_MIN_MS'
  | 'KEY_HOLD_MAX_MS'
  | 'FIRST_KEY_DELAY_MIN_MS'
  | 'FIRST_KEY_DELAY_MAX_MS'
  | 'BURST_BREAK_MIN_MS'
  | 'BURST_KEYS_MAX';

type WheelConstant =
  | 'WHEEL_NOTCH_PX'
  | 'WHEEL_MAX_TICKS'
  | 'WHEEL_BURST_TICKS_MIN'
  | 'WHEEL_BURST_TICKS_MAX'
  | 'WHEEL_TICK_FAST_MS'
  | 'WHEEL_TICK_SLOW_MS'
  | 'WHEEL_BURST_PAUSE_MIN_MS'
  | 'WHEEL_BURST_PAUSE_MAX_MS'
  | 'WHEEL_TICK_FLOOR_MS';

export interface PointerPathModule {
  readonly planPath: (spec: PathSpec, random: Random) => PathPlan | null;
  readonly fitPath: (
    plan: PathPlan,
    windowMs: number | null,
  ) => PathPlan | null;
  readonly pathSteps: (distance: number) => number;
  readonly easeInOutCubic: (t: number) => number;
  readonly constants: Readonly<Record<PathConstant, number>>;
}

/** A small seedable generator for tests: the same seed gives the same values. */
export function seededRandom(seed: number): Random {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4_294_967_296;
  };
}

/** Counts every draw, so a test can see how many values a plan took. */
export function countingRandom(random: Random): {
  readonly random: Random;
  readonly draws: () => number;
} {
  let count = 0;
  return {
    random: () => {
      count += 1;
      return random();
    },
    draws: () => count,
  };
}

export interface TypedKey {
  readonly key: string;
  readonly gapMs: number;
  readonly holdMs: number;
}

export interface TypingPlan {
  readonly keys: readonly TypedKey[];
  readonly totalMs: number;
}

export interface TypingRhythmModule {
  readonly planTyping: (value: string, random: Random) => TypingPlan;
  readonly fitTyping: (
    plan: TypingPlan,
    windowMs: number | null,
  ) => TypingPlan | null;
  readonly constants: Readonly<Record<TypingConstant, number>>;
}

export interface WheelTick {
  readonly dx: number;
  readonly dy: number;
  readonly gapMs: number;
  readonly isBurstEnd: boolean;
}

export interface WheelPlan {
  readonly ticks: readonly WheelTick[];
  readonly totalMs: number;
}

export interface WheelPlanModule {
  readonly planWheel: (
    distance: { readonly dx: number; readonly dy: number },
    random: Random,
  ) => WheelPlan | null;
  readonly fitWheel: (
    plan: WheelPlan,
    windowMs: number | null,
  ) => WheelPlan | null;
  readonly constants: Readonly<Record<WheelConstant, number>>;
}

function evaluate(source: string, exported: string): unknown {
  // The prelude is source text for a script: evaluating it is the point.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(
    `${source}\nreturn ${exported};`,
  ) as () => unknown;
  return factory();
}

/** Evaluates the pointer path runtime the way a generated script carries it. */
export function loadPointerPathPrelude(): PointerPathModule {
  return evaluate(
    `${inputBudgetPrelude}\n${pointerPathPrelude}`,
    `{ planPath, fitPath, pathSteps, easeInOutCubic, constants: { PATH_DRAWS, PATH_PX_PER_STEP, PATH_MIN_STEPS, PATH_MAX_STEPS, EDGE_GUARD_PX, OVERSHOOT_MIN_DISTANCE_PX, OVERSHOOT_MIN_PX, CORRECTION_STEPS, INNER_MARGIN_RATIO, MOVE_MIN_MS, MOVE_MAX_MS, MOVE_FLOOR_MS, STEP_FLOOR_MS, DRAG_SLOWDOWN, FINAL_APPROACH_MAX_PX } }`,
  ) as PointerPathModule;
}

/** Evaluates the typing rhythm the way a generated script carries it. */
export function loadTypingRhythmPrelude(): TypingRhythmModule {
  return evaluate(
    `${inputBudgetPrelude}\n${typingRhythmPrelude}`,
    `{ planTyping, fitTyping, constants: { KEY_FLOOR_MS, KEY_OVERHEAD_MS, KEY_MIN_MS, BURST_SPEEDUP, KEY_HOLD_MIN_MS, KEY_HOLD_MAX_MS, FIRST_KEY_DELAY_MIN_MS, FIRST_KEY_DELAY_MAX_MS, BURST_BREAK_MIN_MS, BURST_KEYS_MAX } }`,
  ) as TypingRhythmModule;
}

/** Evaluates the wheel plan the way a generated script carries it. */
export function loadWheelPlanPrelude(): WheelPlanModule {
  return evaluate(
    `${inputBudgetPrelude}\n${wheelPlanPrelude}`,
    `{ planWheel, fitWheel, constants: { WHEEL_NOTCH_PX, WHEEL_MAX_TICKS, WHEEL_BURST_TICKS_MIN, WHEEL_BURST_TICKS_MAX, WHEEL_TICK_FAST_MS, WHEEL_TICK_SLOW_MS, WHEEL_BURST_PAUSE_MIN_MS, WHEEL_BURST_PAUSE_MAX_MS, WHEEL_TICK_FLOOR_MS } }`,
  ) as WheelPlanModule;
}
