import { expect } from 'vitest';

import type { ConcurrentClock } from './concurrent-clock.ts';
import { concurrentClock } from './concurrent-clock.ts';
import {
  loadInputPrelude,
  loadWheelPrelude,
  seededRandom,
  virtualTime,
} from './load-input-preludes.ts';
import type {
  Box,
  WheelPage,
  WheelProbeState,
  Wheeling,
  WheelSettings,
} from './load-input-preludes.ts';

export const { createWheeling, constants } = loadWheelPrelude();
const { createInput } = loadInputPrelude();
// What a recorded wheel keeps aside for its approach once the visible area is
// read: the floor of a motion, its planning and its late end.
export const APPROACH_ASIDE_MS =
  constants.MOVE_FLOOR_MS +
  constants.WHEEL_APPROACH_PLAN_MS +
  constants.WHEEL_APPROACH_LATE_MS;

export const VISIBLE = { width: 1280, height: 720 };
export const LIST_BOX: Box = { x: 100, y: 200, width: 300, height: 120 };
export const FRACTIONS: WheelProbeState['fractions'] = [
  [0.5, 0.5],
  [0.25, 0.25],
];
export const CHAIN = [{ name: 'list' }];
export const GOAL: [number, number] = [0, 900];
export const FAR_DEADLINE_MS = 60_000;
// What a lookup that names no bound waits: the element timeout of a script.
const STRICT_LOOKUP_MS = 10_000;
export const GONE = new Error('The element to scroll is no longer in the page');
export const PROBE_TIMEOUT_MS = 500;
// What reading the visible area costs: three protocol round trips of a few
// milliseconds each.
export const VISIBLE_READ_MS = 12;
// How long after its call returned a tick lands when it lands after the finish
// stopped waiting for it, in the pause before the read-back: the finish waits
// for a tick on its way the bound of a settle without a window, counted from
// the end of the ticks.
export const PAST_THE_LANDING_WAIT_MS =
  constants.WHEEL_SETTLE_MAX_MS + constants.WHEEL_READBACK_MS / 2;

export interface RigOptions {
  readonly fractions?: WheelProbeState['fractions'];
  readonly isScrolling?: boolean;
  readonly isAlwaysMoving?: boolean;
  readonly canGlide?: boolean;
  readonly hasBox?: boolean;
  readonly start?: [number, number];
  readonly throwsAt?: string;
  readonly isLookupHanging?: boolean;
  /** The page removed the element once it was scrolled to its position. */
  readonly isElementGone?: boolean;
  /** The page removed it only after the exact scrollTo, so only the read-back misses it. */
  readonly isReadBackGone?: boolean;
  /**
   * What the probe answers when asked whether the element is still in the
   * page. By default, until the page removed it at its position.
   */
  readonly isTargetConnected?: boolean;
  /**
   * The ticks still on their way land, and the page removes the element, in
   * the gap right before the probe is asked whether a tick can move it on.
   */
  readonly isRemovedAtQuestion?: boolean;
  /** What the probe reports as the farthest the element scrolls, per axis. */
  readonly maxReach?: [number, number];
  /** Where each axis starts, when it runs from minus its extent to zero. */
  readonly minReach?: [number, number];
  /** The farthest the element can scroll on the vertical axis. */
  readonly maxScroll?: number;
  readonly readBackFailure?: Error;
  /**
   * Waiting becomes concurrent (see `concurrentClock`), so a lead can be
   * bounded by a timer beside its own work. Needed by the cost options below.
   */
  readonly isConcurrent?: boolean;
  /**
   * How long a position read takes, or the read with that index that starts at
   * that moment (concurrent): a read waits for a long task of the page.
   */
  readonly readCostMs?: number | ((index: number, startMs: number) => number);
  /** A read that ends in this failure once its cost has passed (concurrent). */
  readonly readFailure?: Error;
  /** How long releasing the probe takes; Infinity never ends (concurrent). */
  readonly releaseCostMs?: number;
  /** How long detaching the session takes; Infinity never ends (concurrent). */
  readonly detachCostMs?: number;
  /** How long a wheel call takes, or how long the call with that index takes. */
  readonly wheelCostMs?: number | ((index: number) => number);
  /** How long after its call returned a tick lands, or the tick with that index. */
  readonly landingLagMs?: number | ((index: number) => number);
  /**
   * What the protocol calls of the approach cost before it can tell whether its
   * window is long enough (a session, the layout metrics and the detach).
   */
  readonly glideCostMs?: number;
  /** How long the pointer motion itself takes once the approach started. */
  readonly glideRunMs?: number;
  /**
   * Like the real pointer path, which fills its window: the motion ends this
   * long after its deadline, because the call of the last move waits about a
   * frame. Replaces `glideRunMs` when the approach has a deadline.
   */
  readonly glideLateMs?: number;
  /**
   * What planning the path costs on a slow, cold host: charged right after the
   * approach read its clock and before the glide compares what is left with
   * the floor of a motion.
   */
  readonly glidePlanMs?: number;
  /** What the one direct move of a jump costs. */
  readonly jumpCostMs?: number;
  readonly isFailed?: () => boolean;
  readonly guard?: <T>(promise: Promise<T>) => Promise<T>;
}

export interface WheelRig {
  readonly wheeling: Wheeling;
  readonly page: WheelPage;
  readonly log: string[];
  readonly wheels: { dx: number; dy: number; at: number }[];
  readonly glides: { box: Box; deadline: number | null }[];
  /** When each direct move of a jump started. */
  readonly jumps: number[];
  readonly finishes: {
    chain: readonly unknown[];
    position: readonly [number, number];
  }[];
  readonly lookups: { call: string; ms: number }[];
  readonly reads: number[];
  readonly position: [number, number];
  /** Where the element ends once every tick has landed, however late. */
  readonly settled: () => [number, number];
  readonly clock: Pick<ConcurrentClock, 'now' | 'sleep' | 'sleeps'>;
  /** Drives a concurrent rig's clock until the work ends. */
  readonly run: ConcurrentClock['run'];
  readonly lead: (
    chain?: readonly unknown[],
    goal?: readonly [number, number],
    deadline?: number | null,
  ) => Promise<void>;
}

const NEVER = new Promise<never>(() => undefined);

export function rig(options: RigOptions = {}): WheelRig {
  const concurrent = options.isConcurrent === true ? concurrentClock() : null;
  const clock = concurrent ?? virtualTime();
  const costOf = (ms: number | undefined): Promise<void> =>
    ms === undefined || concurrent === null
      ? Promise.resolve()
      : ms === Infinity
        ? NEVER
        : concurrent.sleep(ms);
  const log: string[] = [];
  const wheels: { dx: number; dy: number; at: number }[] = [];
  const glides: { box: Box; deadline: number | null }[] = [];
  const jumps: number[] = [];
  const finishes: {
    chain: readonly unknown[];
    position: readonly [number, number];
  }[] = [];
  const lookups: { call: string; ms: number }[] = [];
  const reads: number[] = [];
  const position: [number, number] = options.start ?? [0, 0];
  // The goal of the lead in progress: the position the page removes it at.
  let aim: readonly [number, number] = GOAL;
  // Chromium applies a wheel tick after the call returned: a tick with a lag is
  // pending until the clock passes its landing time.
  const pending: { dx: number; dy: number; at: number }[] = [];
  let positionReads = 0;
  const apply = (dx: number, dy: number): void => {
    position[0] += dx;
    position[1] = Math.min(position[1] + dy, options.maxScroll ?? Infinity);
  };
  const land = (isEverything = false): void => {
    for (const tick of pending.splice(0)) {
      if (isEverything || tick.at <= clock.now()) apply(tick.dx, tick.dy);
      else pending.push(tick);
    }
  };
  const isBelowFloor = (deadline: number | null): boolean =>
    deadline !== null && deadline - clock.now() < constants.MOVE_FLOOR_MS;
  // Like the real pointer path, which fills its window when it has one.
  const runMsOf = (deadline: number | null): number =>
    deadline !== null && options.glideLateMs !== undefined
      ? deadline + options.glideLateMs - clock.now()
      : (options.glideRunMs ?? 0);
  const page: WheelPage = {
    mouse: {
      wheel: async (dx, dy) => {
        wheels.push({ dx, dy, at: clock.now() });
        const cost = options.wheelCostMs;
        if (cost !== undefined) {
          const costMs =
            typeof cost === 'number' ? cost : cost(wheels.length - 1);
          if (concurrent === null) clock.sleep(costMs).catch(() => undefined);
          else await costOf(costMs);
        }
        if (options.isScrolling === false) return;
        const lag = options.landingLagMs;
        const lagMs = typeof lag === 'function' ? lag(wheels.length - 1) : lag;
        if (lagMs === undefined) apply(dx, dy);
        else pending.push({ dx, dy, at: clock.now() + lagMs });
      },
    },
  };
  const throwIf = (name: string): void => {
    if (options.throwsAt === name) throw new Error(`${name} failed`);
  };
  const state = (fractions: WheelProbeState['fractions']): WheelProbeState => ({
    isFound: true,
    fractions,
    error: '',
    max: options.maxReach ?? null,
    min: options.minReach ?? null,
  });
  const applyScroll = (
    chain: readonly unknown[],
    target: readonly [number, number],
  ): Promise<void> => {
    land();
    finishes.push({ chain, position: target });
    position[0] = target[0];
    position[1] = target[1];
    return Promise.resolve();
  };
  const readPosition = async (): Promise<[number, number]> => {
    const cost = options.readCostMs;
    const index = positionReads;
    positionReads += 1;
    await costOf(typeof cost === 'function' ? cost(index, clock.now()) : cost);
    if (options.readFailure !== undefined) throw options.readFailure;
    land();
    if (options.isAlwaysMoving === true) position[1] += 1;
    return [...position];
  };
  // The page removes the element once it is at the goal, and an element at
  // the end of its extent cannot move on.
  const canMoveOn = (): boolean => {
    land(options.isRemovedAtQuestion === true);
    if (options.isRemovedAtQuestion === true) return false;
    const isAtAim = position[0] === aim[0] && position[1] === aim[1];
    const hasRoom = position[1] < (options.maxScroll ?? Infinity);
    const isConnected =
      options.isTargetConnected ?? !(options.isElementGone === true && isAtAim);
    return isConnected && hasRoom;
  };
  const settings: WheelSettings = {
    scrolling: {
      withSession: async (...call) => {
        const [{ lookupMs }, run] = call;
        lookups.push({ call: 'withSession', ms: lookupMs() });
        if (options.isLookupHanging === true)
          return new Promise<never>(() => undefined);
        try {
          return await run({ id: 'session' });
        } finally {
          await costOf(options.detachCostMs);
          log.push('detach');
        }
      },
      probeElement: (_session, _chain, probe) => {
        log.push('probeElement');
        lookups.push({
          call: 'probeElement',
          ms: probe.lookupMs(),
        });
        throwIf('probeElement');
        expect(probe.args).toHaveLength(1);
        return Promise.resolve({
          type: 'probe-type',
          worlds: [7, 8],
          states: [
            { isFound: false, fractions: [], error: '' },
            state(options.fractions ?? FRACTIONS),
          ],
        });
      },
      worldsOf: () => Promise.resolve([7]),
      callInWorld: async ({ world }, fn) => {
        log.push(`${fn.name}@${String(world)}`);
        throwIf(fn.name);
        if (fn.name === 'readWheelProbe') {
          return state(options.fractions ?? FRACTIONS);
        }
        if (fn.name === 'readWheelPosition') return readPosition();
        if (fn.name === 'canWheelTargetMoveOn') return canMoveOn();
        if (fn.name === 'releaseWheelProbe')
          await costOf(options.releaseCostMs);
        return null;
      },
      scrollTo: (_page, chain, target) => {
        log.push('scrollTo');
        if (options.isElementGone === true) return Promise.reject(GONE);
        return applyScroll(chain, target);
      },
      scrollWithin: async (...call) => {
        const [, chain, { position: target, lookupMs }] = call;
        log.push('scrollWithin');
        lookups.push({ call: 'scrollWithin', ms: lookupMs() });
        if (options.isElementGone !== true) return applyScroll(chain, target);
        await clock.sleep(lookupMs());
        throw GONE;
      },
      positionOf: async (_page, _chain, lookupMs?: () => number) => {
        const waitMs = lookupMs?.() ?? STRICT_LOOKUP_MS;
        lookups.push({ call: 'positionOf', ms: waitMs });
        if (options.isElementGone === true || options.isReadBackGone === true) {
          await clock.sleep(waitMs);
          throw GONE;
        }
        if (options.readBackFailure !== undefined)
          throw options.readBackFailure;
        land();
        reads.push(clock.now());
        return [...position] as [number, number];
      },
    },
    pointing: {
      measure: () =>
        Promise.resolve(options.hasBox === false ? null : LIST_BOX),
      visibleOf: async () => {
        await clock.sleep(options.glideCostMs ?? VISIBLE_READ_MS);
        return VISIBLE;
      },
      glide: async (_page, box, glideOptions) => {
        glides.push({ box, deadline: glideOptions.deadline });
        if (options.canGlide === false) return null;
        // Like the real pointer path, which reads the visible area through the
        // protocol first, unless it is handed one, and only then finds its
        // window shorter than the floor of any motion.
        if (glideOptions.visible == null)
          await clock.sleep(options.glideCostMs ?? VISIBLE_READ_MS);
        await clock.sleep(options.glidePlanMs ?? 0);
        const { deadline } = glideOptions;
        const spot = { x: box.x + 1, y: box.y + 1 };
        if (isBelowFloor(deadline)) {
          if (glideOptions.canJump !== true) return null;
          jumps.push(clock.now());
          await clock.sleep(options.jumpCostMs ?? constants.WHEEL_CALL_COST_MS);
          return spot;
        }
        await clock.sleep(runMsOf(deadline));
        return spot;
      },
    },
    sleep: clock.sleep,
    now: clock.now,
    guard: options.guard ?? ((promise) => promise),
    isFailed: options.isFailed ?? (() => false),
  };
  const wheeling = createWheeling(settings);
  // A lead runs the way the runtime runs it: as the lead of a scroll plan, which
  // stops waiting for it at its offset.
  const input = createInput({
    pointing: {},
    typing: {},
    wheeling,
    timing: {
      isHuman: false,
      inputRandom: (_ordinal, purpose) =>
        seededRandom(purpose === 'WHEEL' ? 3 : 4),
      advanceLegacyKeyDraws: () => undefined,
    },
    hovering: { hover: () => Promise.resolve() },
    settling: { arm: () => undefined },
    failing: {
      guard: settings.guard,
      isFailed: settings.isFailed,
    },
    deadlineFor: (offsetMs) => offsetMs,
    timeout: concurrent === null ? () => NEVER : concurrent.sleep,
    now: clock.now,
  });
  return {
    wheeling,
    page,
    log,
    wheels,
    glides,
    jumps,
    finishes,
    lookups,
    reads,
    position,
    // Where the element ends once every tick has landed, however late.
    settled: (): [number, number] => {
      land(true);
      return [...position];
    },
    clock,
    run: (work) => (concurrent === null ? work : concurrent.run(work)),
    lead: (
      chain: readonly unknown[] = CHAIN,
      goal: readonly [number, number] = GOAL,
      deadline: number | null = null,
    ) => {
      aim = goal;
      const led = input.scroll(page, chain, goal).lead(deadline);
      return concurrent === null ? led : concurrent.run(led);
    },
  };
}

export const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);
