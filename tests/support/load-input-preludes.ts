import { inputBudgetPrelude } from '../../src/script-generation/domain/input-budget-prelude.ts';
import { typingPrelude } from '../../src/script-generation/domain/typing-prelude.ts';
import { pointerPrelude } from '../../src/script-generation/domain/pointer-prelude.ts';
import { inputPrelude } from '../../src/script-generation/domain/input-prelude.ts';
import { wheelPrelude } from '../../src/script-generation/domain/wheel-prelude.ts';
import { wheelProbePrelude } from '../../src/script-generation/domain/wheel-probe-prelude.ts';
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
  | 'WHEEL_TICK_FLOOR_MS'
  | 'WHEEL_CALL_COST_MS';

export interface PointerPathModule {
  readonly planPath: (spec: PathSpec, random: Random) => PathPlan | null;
  readonly fitPath: (
    plan: PathPlan,
    windowMs: number | null,
  ) => PathPlan | null;
  readonly pathSteps: (distance: number) => number;
  readonly centreOf: (box: Box) => Point;
  readonly isWithin: (point: Point, box: Box, margin: number) => boolean;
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
  readonly wheelSpanMs: (plan: WheelPlan) => number;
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
    `{ planPath, fitPath, pathSteps, centreOf, isWithin, easeInOutCubic, constants: { PATH_DRAWS, PATH_PX_PER_STEP, PATH_MIN_STEPS, PATH_MAX_STEPS, EDGE_GUARD_PX, OVERSHOOT_MIN_DISTANCE_PX, OVERSHOOT_MIN_PX, CORRECTION_STEPS, INNER_MARGIN_RATIO, MOVE_MIN_MS, MOVE_MAX_MS, MOVE_FLOOR_MS, STEP_FLOOR_MS, DRAG_SLOWDOWN, FINAL_APPROACH_MAX_PX } }`,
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
    `{ planWheel, fitWheel, wheelSpanMs, constants: { WHEEL_NOTCH_PX, WHEEL_MAX_TICKS, WHEEL_BURST_TICKS_MIN, WHEEL_BURST_TICKS_MAX, WHEEL_TICK_FAST_MS, WHEEL_TICK_SLOW_MS, WHEEL_BURST_PAUSE_MIN_MS, WHEEL_BURST_PAUSE_MAX_MS, WHEEL_TICK_FLOOR_MS, WHEEL_CALL_COST_MS } }`,
  ) as WheelPlanModule;
}

export interface WheelProbeSettings {
  readonly isPage: boolean;
}

export interface WheelProbeState {
  readonly isFound: boolean;
  readonly fractions: readonly (readonly [number, number])[];
  readonly error: string;
  /** How far the target scrolls on each axis; null when unknown. */
  readonly max?: readonly [number, number] | null;
  /** Where the range of each axis starts: zero, or minus the extent when it runs from negative to zero. */
  readonly min?: readonly [number, number] | null;
}

/** The isolated-world functions of the wheel probe, to run in a real page. */
export interface WheelProbeModule {
  readonly armWheelProbe: (type: string, settings: WheelProbeSettings) => void;
  readonly readWheelProbe: (type: string) => WheelProbeState;
  readonly readWheelPosition: (type: string) => [number, number] | null;
  readonly canWheelTargetMoveOn: (
    type: string,
    toward: readonly [number, number],
  ) => boolean;
  readonly releaseWheelProbe: (type: string) => void;
}

export function loadWheelProbePrelude(): WheelProbeModule {
  return evaluate(
    wheelProbePrelude,
    '{ armWheelProbe, readWheelProbe, readWheelPosition, canWheelTargetMoveOn, releaseWheelProbe }',
  ) as WheelProbeModule;
}

export interface FakeMouse {
  readonly move: (x: number, y: number) => Promise<void>;
}

export interface FakePage {
  readonly mouse: FakeMouse;
}

export interface TrialOptions {
  readonly position: Point;
  readonly timeout: number;
}

export interface FakeLocator {
  readonly page: () => FakePage;
  readonly boundingBox: (options: {
    readonly timeout: number;
  }) => Promise<Box | null>;
}

export interface PointingSettings {
  readonly context: {
    readonly newCDPSession: (page: FakePage) => Promise<FakeSession>;
  };
  readonly sleep: (ms: number) => Promise<void>;
  readonly now: () => number;
  readonly guard: <T>(promise: Promise<T>) => Promise<T>;
  readonly isFailed: () => boolean;
}

export interface FakeSession {
  readonly send: (method: string) => Promise<unknown>;
  readonly detach: () => Promise<void>;
}

export interface LeadOptions {
  readonly random: Random;
  readonly deadline: number | null;
  readonly canOvershoot: boolean;
  readonly trial: ((options: TrialOptions) => Promise<void>) | null;
  /** False for an action that sends no mouse event, such as a select. */
  readonly isPointerMoved?: boolean;
  readonly signal?: { isStopped: boolean };
}

export interface Pointing {
  readonly lead: (
    locator: FakeLocator,
    options: LeadOptions,
  ) => Promise<{ readonly position: Point | null }>;
  readonly carry: (
    locator: FakeLocator,
    options: Pick<LeadOptions, 'random' | 'deadline'>,
  ) => Promise<Point | null>;
  readonly rest: (
    locator: FakeLocator,
    deadline: number | null,
  ) => Promise<void>;
  readonly glide: (
    page: FakePage,
    box: Box,
    options: {
      readonly random: Random;
      readonly deadline: number | null;
      readonly canOvershoot: boolean;
      readonly slowdown: number;
      readonly canJump?: boolean;
    },
  ) => Promise<Point | null>;
  readonly measure: (
    locator: FakeLocator,
    deadline: number | null,
  ) => Promise<Box | null>;
  readonly visibleOf: (page: FakePage) => Promise<Visible | null>;
  readonly stateOf: (page: FakePage) => Point | undefined;
}

export interface PointerModule {
  readonly createPointing: (settings: PointingSettings) => Pointing;
}

/** Evaluates the pointer runtime the way a generated script carries it. */
export function loadPointerPrelude(): PointerModule {
  return evaluate(
    `${inputBudgetPrelude}\n${pointerPathPrelude}\n${pointerPrelude}`,
    '{ createPointing }',
  ) as PointerModule;
}

/** A clock that only moves when something sleeps, so lead times are exact. */
export function virtualTime(): {
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly sleeps: number[];
} {
  let current = 0;
  const sleeps: number[] = [];
  return {
    now: () => current,
    sleeps,
    sleep: (ms) => {
      sleeps.push(ms);
      current += ms;
      return Promise.resolve();
    },
  };
}

export interface TypingLocator {
  readonly click: (options: Readonly<Record<string, unknown>>) => Promise<void>;
  /** How many elements match now; no wait. */
  readonly count: () => Promise<number>;
  readonly inputValue: (options?: {
    readonly timeout: number;
  }) => Promise<string>;
  readonly fill: (
    value: string,
    options?: { readonly timeout: number },
  ) => Promise<void>;
  readonly pressSequentially: (
    key: string,
    options: { readonly delay: number; readonly timeout: number },
  ) => Promise<void>;
  readonly press: (
    chord: string,
    options: { readonly delay: number; readonly timeout: number },
  ) => Promise<void>;
  /** The elements of this locator that the other one also matches. */
  readonly and: (other: unknown) => { readonly count: () => Promise<number> };
  readonly page: () => {
    readonly locator: (selector: string) => unknown;
    readonly isClosed: () => boolean;
  };
}

export interface TypingSettings {
  readonly pointing: {
    readonly lead: (
      locator: TypingLocator,
      options: {
        readonly random: Random;
        readonly deadline: number | null;
        readonly canOvershoot: boolean;
        readonly trial: (options: TrialOptions) => Promise<void>;
      },
    ) => Promise<{ readonly position: Point | null }>;
  };
  readonly sleep: (ms: number) => Promise<void>;
  readonly now: () => number;
  readonly guard: <T>(promise: Promise<T>) => Promise<T>;
  readonly isFailed: () => boolean;
}

export interface Typing {
  readonly lead: (
    locator: TypingLocator,
    options: {
      readonly rhythm: TypingPlan;
      readonly deadline: number | null;
      readonly isFocused: boolean;
      readonly random: Random;
      readonly arm: () => void;
      readonly signal?: { isStopped: boolean };
    },
  ) => Promise<void>;
  readonly finish: (locator: TypingLocator, value: string) => Promise<void>;
}

export interface TypingModule {
  readonly createTyping: (settings: TypingSettings) => Typing;
  readonly planTyping: TypingRhythmModule['planTyping'];
}

/** Evaluates the typing runtime the way a generated script carries it. */
export function loadTypingPrelude(): TypingModule {
  return evaluate(
    `${inputBudgetPrelude}\n${typingRhythmPrelude}\n${typingPrelude}`,
    '{ createTyping, planTyping }',
  ) as TypingModule;
}

export interface WheelPage {
  readonly mouse: {
    readonly wheel: (dx: number, dy: number) => Promise<void>;
  };
}

export interface WheelSettings {
  readonly scrolling: {
    readonly withSession: <T>(
      ...call: [
        target: {
          readonly page: WheelPage;
          readonly chain: readonly unknown[];
          readonly lookupMs: () => number;
        },
        run: (session: unknown) => Promise<T>,
      ]
    ) => Promise<T>;
    readonly probeElement: (
      session: unknown,
      chain: readonly unknown[],
      probe: {
        readonly args: readonly unknown[];
        readonly lookupMs: () => number;
      },
    ) => Promise<{
      readonly type: string;
      readonly worlds: readonly number[];
      readonly states: readonly WheelProbeState[];
    }>;
    readonly worldsOf: (session: unknown) => Promise<number[]>;
    readonly callInWorld: (
      ...call: [
        where: { session: unknown; world: number },
        fn: (...args: never[]) => unknown,
        args: readonly unknown[],
      ]
    ) => Promise<unknown>;
    readonly scrollTo: (
      page: WheelPage,
      chain: readonly unknown[],
      position: readonly [number, number],
    ) => Promise<void>;
    readonly scrollWithin: (
      ...call: [
        page: WheelPage,
        chain: readonly unknown[],
        options: {
          position: readonly [number, number];
          lookupMs: () => number;
        },
      ]
    ) => Promise<void>;
    readonly positionOf: (
      page: WheelPage,
      chain: readonly unknown[],
      lookupMs: () => number,
    ) => Promise<readonly [number, number] | null>;
  };
  readonly pointing: {
    readonly measure: (
      locator: unknown,
      deadline: number | null,
    ) => Promise<Box | null>;
    readonly visibleOf: (page: WheelPage) => Promise<Visible | null>;
    readonly glide: (
      page: WheelPage,
      box: Box,
      options: {
        readonly random: Random;
        readonly deadline: number | null;
        readonly canOvershoot: boolean;
        readonly slowdown: number;
        readonly visible?: Visible | null;
        readonly canJump?: boolean;
      },
    ) => Promise<Point | null>;
  };
  readonly sleep: (ms: number) => Promise<void>;
  readonly now: () => number;
  readonly guard: <T>(promise: Promise<T>) => Promise<T>;
  readonly isFailed: () => boolean;
}

export interface Wheeling {
  readonly lead: (
    ...call: [
      page: WheelPage,
      chain: readonly unknown[],
      options: {
        readonly goal: readonly [number, number];
        readonly random: Random;
        readonly approachRandom: Random;
        readonly deadline: number | null;
      },
    ]
  ) => Promise<void>;
  readonly finish: (
    page: WheelPage,
    chain: readonly unknown[],
    position: readonly [number, number],
  ) => Promise<void>;
}

export interface WheelModule {
  readonly createWheeling: (settings: WheelSettings) => Wheeling;
  readonly constants: Readonly<
    Record<
      | 'LEAD_END_MARGIN_MS'
      | 'WHEEL_SETTLE_MAX_MS'
      | 'WHEEL_STABLE_MS'
      | 'WHEEL_SETTLE_RESERVE_MS'
      | 'WHEEL_READBACK_MS'
      | 'WHEEL_CALL_COST_MS'
      | 'WHEEL_APPROACH_LATE_MS'
      | 'WHEEL_APPROACH_PLAN_MS'
      | 'WHEEL_PREPARE_CALLS'
      | 'WHEEL_READBACK_LOOKUP_MS'
      | 'WHEEL_POLL_MS'
      | 'WHEEL_STALL_BURSTS'
      | 'MOVE_FLOOR_MS',
      number
    >
  >;
}

/** Evaluates the wheel runtime the way a generated script carries it. */
export function loadWheelPrelude(): WheelModule {
  return evaluate(
    `${inputBudgetPrelude}\n${wheelPlanPrelude}\n${wheelProbePrelude}\n${wheelPrelude}`,
    '{ createWheeling, constants: { LEAD_END_MARGIN_MS, WHEEL_SETTLE_MAX_MS, WHEEL_STABLE_MS, WHEEL_SETTLE_RESERVE_MS, WHEEL_READBACK_MS, WHEEL_CALL_COST_MS, WHEEL_APPROACH_LATE_MS, WHEEL_APPROACH_PLAN_MS, WHEEL_PREPARE_CALLS, WHEEL_READBACK_LOOKUP_MS, WHEEL_POLL_MS, WHEEL_STALL_BURSTS, MOVE_FLOOR_MS } }',
  ) as WheelModule;
}

export interface InputPlan {
  readonly lead: (deadline: number | null) => Promise<void>;
  readonly perform: () => Promise<void>;
  readonly setArming: (shouldArm: boolean) => void;
}

export interface InputSettings {
  readonly pointing: unknown;
  readonly typing: unknown;
  readonly wheeling: unknown;
  readonly timing: {
    readonly isHuman: boolean;
    readonly inputRandom: (ordinal: number, purpose: string) => Random;
    readonly advanceLegacyKeyDraws: (count: number) => void;
  };
  readonly hovering: {
    readonly hover: (locator: unknown, position: Point | null) => Promise<void>;
  };
  readonly settling: { readonly arm: () => void };
  readonly failing: {
    readonly guard: <T>(promise: Promise<T>) => Promise<T>;
    readonly isFailed: () => boolean;
  };
  readonly deadlineFor: (offsetMs: number) => number;
  /** A timer that runs beside the work it bounds, never in its sequence. */
  readonly timeout: (ms: number) => Promise<void>;
  readonly now: () => number;
}

export interface Input {
  readonly click: (locator: unknown, options?: object) => InputPlan;
  readonly dblclick: (locator: unknown, options?: object) => InputPlan;
  readonly check: (locator: unknown, isChecked: boolean) => InputPlan;
  readonly hover: (locator: unknown) => InputPlan;
  readonly select: (locator: unknown, values: readonly string[]) => InputPlan;
  readonly fill: (
    locator: unknown,
    value: string,
    options?: {
      readonly isFocused?: boolean;
      readonly nativeValue?: () => Promise<string | null>;
    },
  ) => InputPlan;
  readonly scroll: (
    page: unknown,
    chain: readonly unknown[],
    position: readonly [number, number],
  ) => InputPlan;
  readonly drag: (
    source: unknown,
    target: unknown,
    options?: { readonly nextOffsetMs: number | null },
  ) => InputPlan;
}

export interface InputModule {
  readonly createInput: (settings: InputSettings) => Input;
}

/** Evaluates the input runtime the way a generated script carries it. */
export function loadInputPrelude(): InputModule {
  return evaluate(
    `${inputBudgetPrelude}\n${typingRhythmPrelude}\n${inputPrelude}`,
    '{ createInput }',
  ) as InputModule;
}
