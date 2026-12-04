import { describe, expect, it } from 'vitest';

import {
  loadWheelPrelude,
  seededRandom,
  virtualTime,
} from '../../support/load-input-preludes.ts';
import type {
  Box,
  Point,
  WheelPage,
  WheelProbeState,
  WheelSettings,
} from '../../support/load-input-preludes.ts';

const { createWheeling, constants } = loadWheelPrelude();

const VISIBLE = { width: 1280, height: 720 };
const LIST_BOX: Box = { x: 100, y: 200, width: 300, height: 120 };
const FRACTIONS: WheelProbeState['fractions'] = [
  [0.5, 0.5],
  [0.25, 0.25],
];
const CHAIN = [{ name: 'list' }];
const GOAL: [number, number] = [0, 900];
const FAR_DEADLINE_MS = 60_000;
const PROBE_TIMEOUT_MS = 500;

interface RigOptions {
  readonly fractions?: WheelProbeState['fractions'];
  readonly isScrolling?: boolean;
  readonly isAlwaysMoving?: boolean;
  readonly canGlide?: boolean;
  readonly hasBox?: boolean;
  readonly start?: [number, number];
  readonly throwsAt?: string;
  readonly isLookupHanging?: boolean;
  readonly wheelCostMs?: number;
  readonly landingLagMs?: number;
  readonly isFailed?: () => boolean;
  readonly guard?: <T>(promise: Promise<T>) => Promise<T>;
}

function rig(options: RigOptions = {}) {
  const clock = virtualTime();
  const log: string[] = [];
  const wheels: { dx: number; dy: number; at: number }[] = [];
  const glides: { box: Box; deadline: number | null }[] = [];
  const finishes: {
    chain: readonly unknown[];
    position: readonly [number, number];
  }[] = [];
  const lookups: { call: string; ms: number }[] = [];
  const reads: number[] = [];
  const position: [number, number] = options.start ?? [0, 0];
  // Chromium applies a wheel tick after the call returned: a tick with a lag is
  // pending until the clock passes its landing time.
  const pending: { dx: number; dy: number; at: number }[] = [];
  const apply = (dx: number, dy: number): void => {
    position[0] += dx;
    position[1] += dy;
  };
  const land = (isEverything = false): void => {
    for (const tick of pending.splice(0)) {
      if (isEverything || tick.at <= clock.now()) apply(tick.dx, tick.dy);
      else pending.push(tick);
    }
  };
  const page: WheelPage = {
    mouse: {
      wheel: (dx, dy) => {
        wheels.push({ dx, dy, at: clock.now() });
        if (options.wheelCostMs !== undefined) {
          clock.sleep(options.wheelCostMs).catch(() => undefined);
        }
        if (options.isScrolling === false) return Promise.resolve();
        if (options.landingLagMs === undefined) apply(dx, dy);
        else pending.push({ dx, dy, at: clock.now() + options.landingLagMs });
        return Promise.resolve();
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
  });
  const settings: WheelSettings = {
    scrolling: {
      withSession: async (...call) => {
        const [{ lookupMs }, run] = call;
        lookups.push({ call: 'withSession', ms: lookupMs?.() ?? Number.NaN });
        if (options.isLookupHanging === true)
          return new Promise<never>(() => undefined);
        try {
          return await run({ id: 'session' });
        } finally {
          log.push('detach');
        }
      },
      probeElement: (_session, _chain, probe) => {
        log.push('probeElement');
        lookups.push({
          call: 'probeElement',
          ms: probe.lookupMs?.() ?? Number.NaN,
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
      callInWorld: (_session, world, fn) => {
        log.push(`${fn.name}@${String(world)}`);
        throwIf(fn.name);
        if (fn.name === 'readWheelProbe') {
          return Promise.resolve(state(options.fractions ?? FRACTIONS));
        }
        if (fn.name === 'readWheelPosition') {
          land();
          if (options.isAlwaysMoving === true) position[1] += 1;
          return Promise.resolve([...position]);
        }
        return Promise.resolve(null);
      },
      scrollTo: (_page, chain, target) => {
        land();
        finishes.push({ chain, position: target });
        position[0] = target[0];
        position[1] = target[1];
        return Promise.resolve();
      },
      positionOf: () => {
        land();
        reads.push(clock.now());
        return Promise.resolve<[number, number]>([...position]);
      },
    },
    pointing: {
      measure: () =>
        Promise.resolve(options.hasBox === false ? null : LIST_BOX),
      visibleOf: () => Promise.resolve(VISIBLE),
      glide: (_page, box, glideOptions) => {
        glides.push({ box, deadline: glideOptions.deadline });
        if (options.canGlide === false) return Promise.resolve(null);
        return Promise.resolve<Point>({ x: box.x + 1, y: box.y + 1 });
      },
    },
    sleep: clock.sleep,
    now: clock.now,
    guard: options.guard ?? ((promise) => promise),
    isFailed: options.isFailed ?? (() => false),
  };
  const wheeling = createWheeling(settings);
  return {
    wheeling,
    page,
    log,
    wheels,
    glides,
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
    lead: (
      chain: readonly unknown[] = CHAIN,
      goal: readonly [number, number] = GOAL,
      deadline: number | null = null,
    ) =>
      wheeling.lead(page, chain, goal, {
        random: seededRandom(3),
        approachRandom: seededRandom(4),
        deadline,
      }),
  };
}

const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

describe('src/script-generation/domain/wheel-prelude.ts', () => {
  describe('lead on an element', () => {
    it('finds the element in its frames, then sends wheel ticks that add up to the distance', async () => {
      const subject = rig();

      await subject.lead();

      expect(subject.log).toContain('probeElement');
      expect(sum(subject.wheels.map((wheel) => wheel.dy))).toBe(900);
      expect(sum(subject.wheels.map((wheel) => wheel.dx))).toBe(0);
      expect(subject.position).toStrictEqual([0, 900]);
      expect(subject.wheels.length).toBeGreaterThan(3);
    });

    it('never sends a tick bigger than what is left', async () => {
      const subject = rig({ start: [0, 340] });
      let remaining = 900 - 340;

      await subject.lead();

      for (const wheel of subject.wheels) {
        expect(wheel.dy).toBeGreaterThan(0);
        expect(wheel.dy).toBeLessThanOrEqual(remaining);
        remaining -= wheel.dy;
      }
      expect(remaining).toBe(0);
    });

    it('moves the pointer onto a clear point mapped onto the box of the element', async () => {
      const subject = rig();

      await subject.lead();

      expect(subject.glides).toHaveLength(1);
      const glide = subject.glides.at(0)?.box;
      const centre = { x: (glide?.x ?? 0) + 1, y: (glide?.y ?? 0) + 1 };
      const candidates = FRACTIONS.map(([fx, fy]) => ({
        x: LIST_BOX.x + fx * LIST_BOX.width,
        y: LIST_BOX.y + fy * LIST_BOX.height,
      }));
      expect(candidates).toContainEqual(centre);
    });

    it('releases the probe in every world and detaches', async () => {
      const subject = rig();

      await subject.lead();

      expect(
        subject.log.filter((entry) => entry.startsWith('releaseWheelProbe')),
      ).toStrictEqual(['releaseWheelProbe@7', 'releaseWheelProbe@8']);
      expect(subject.log.at(-1)).toBe('detach');
    });
  });

  describe('lead on the page', () => {
    it('arms the page probe in the main frame and maps its points onto the visible area', async () => {
      const subject = rig({ fractions: [[0.5, 0.5]] });

      await subject.lead([], [0, 700]);

      expect(subject.log).not.toContain('probeElement');
      expect(subject.log.slice(0, 2)).toStrictEqual([
        'armWheelProbe@7',
        'readWheelProbe@7',
      ]);
      const glide = subject.glides.at(0)?.box;
      expect({ x: (glide?.x ?? 0) + 1, y: (glide?.y ?? 0) + 1 }).toStrictEqual({
        x: VISIBLE.width / 2,
        y: VISIBLE.height / 2,
      });
      expect(subject.position).toStrictEqual([0, 700]);
      expect(subject.log.at(-2)).toBe('releaseWheelProbe@7');
    });
  });

  describe('when the wheel cannot help', () => {
    it('sends nothing and does not move the pointer when no point is clear', async () => {
      const subject = rig({ fractions: [] });

      await subject.lead();

      expect(subject.wheels).toStrictEqual([]);
      expect(subject.glides).toStrictEqual([]);
      expect(subject.log.at(-1)).toBe('detach');
    });

    it('sends nothing when the pointer cannot be moved there', async () => {
      const subject = rig({ canGlide: false });

      await subject.lead();

      expect(subject.wheels).toStrictEqual([]);
    });

    it('sends nothing when the box of the element cannot be measured', async () => {
      const subject = rig({ hasBox: false });

      await subject.lead();

      expect(subject.wheels).toStrictEqual([]);
    });

    it('sends nothing when the element is already where it has to be', async () => {
      const subject = rig({ start: [0, 900] });

      await subject.lead();

      expect(subject.wheels).toStrictEqual([]);
      expect(subject.glides).toStrictEqual([]);
    });

    it('stops after a few bursts that make no progress, and does not chain on', async () => {
      const working = rig();
      await working.lead([], [0, 3000]);
      const stuck = rig({ isScrolling: false });

      await stuck.lead([], [0, 3000]);

      expect(stuck.wheels.length).toBeGreaterThan(0);
      expect(stuck.wheels.length).toBeLessThan(working.wheels.length);
      expect(stuck.position).toStrictEqual([0, 0]);
    });

    it('swallows an error of the probe and still releases', async () => {
      const subject = rig({ throwsAt: 'readWheelPosition' });

      await expect(subject.lead()).resolves.toBeUndefined();

      expect(subject.wheels).toStrictEqual([]);
      expect(
        subject.log.filter((entry) => entry.startsWith('releaseWheelProbe'))
          .length,
      ).toBeGreaterThan(0);
    });

    it('swallows an error of the element lookup', async () => {
      const subject = rig({ throwsAt: 'probeElement' });

      await expect(subject.lead()).resolves.toBeUndefined();

      expect(subject.wheels).toStrictEqual([]);
      expect(subject.log.at(-1)).toBe('detach');
    });
  });

  describe('the recorded window', () => {
    it('ends the last tick a settle reserve before the deadline when the natural plan fits, and asks the approach to end before the ticks', async () => {
      const subject = rig();
      const ticksEnd = FAR_DEADLINE_MS - constants.WHEEL_SETTLE_RESERVE_MS;

      await subject.lead(CHAIN, GOAL, FAR_DEADLINE_MS);

      const last = subject.wheels.at(-1);
      expect(last?.at).toBeLessThanOrEqual(ticksEnd);
      expect(last?.at).toBeGreaterThan(ticksEnd - 500);
      expect(subject.glides.at(0)?.deadline).toBeLessThan(ticksEnd);
      expect(subject.position).toStrictEqual([0, 900]);
    });

    it('stops sending ticks once they run past the deadline, leaving the rest to the exact scrollTo', async () => {
      const natural = rig();
      await natural.lead(CHAIN, GOAL, FAR_DEADLINE_MS);
      const deadline = 5000;
      const slow = rig({ wheelCostMs: 400 });

      await slow.lead(CHAIN, GOAL, deadline);

      expect(slow.wheels.length).toBeGreaterThan(0);
      expect(slow.wheels.length).toBeLessThan(natural.wheels.length);
      expect(slow.wheels.at(-1)?.at).toBeLessThanOrEqual(
        deadline - constants.WHEEL_SETTLE_RESERVE_MS,
      );
    });

    it('compresses the ticks into a short window and sends none below the floor', async () => {
      const natural = rig();
      await natural.lead();
      const naturalSpan =
        (natural.wheels.at(-1)?.at ?? 0) - (natural.wheels[0]?.at ?? 0);
      const short = rig();
      await short.lead(
        CHAIN,
        GOAL,
        naturalSpan / 2 + constants.WHEEL_SETTLE_RESERVE_MS,
      );
      const shortSpan =
        (short.wheels.at(-1)?.at ?? 0) - (short.wheels[0]?.at ?? 0);
      expect(short.wheels.length).toBe(natural.wheels.length);
      expect(shortSpan).toBeLessThan(naturalSpan);

      const none = rig();
      await none.lead(CHAIN, GOAL, constants.WHEEL_SETTLE_RESERVE_MS + 5);
      expect(none.wheels).toStrictEqual([]);
    });
  });

  describe('a tick that lands after its call returned', () => {
    const deadlineMs = 5000;

    it.each([20, 40, 70, 90])(
      'ends exactly on the goal in recorded mode when a tick lands %i ms late',
      async (lagMs) => {
        const subject = rig({ landingLagMs: lagMs });

        await subject.lead(CHAIN, GOAL, deadlineMs);
        await subject.wheeling.finish(subject.page, CHAIN, GOAL);

        expect(subject.settled()).toStrictEqual(GOAL);
      },
    );

    it('waits for the last tick to land before the exact scrollTo, also when a tick was dropped at the deadline', async () => {
      const subject = rig({ landingLagMs: 40, wheelCostMs: 400 });

      await subject.lead(CHAIN, GOAL, deadlineMs);
      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.wheels.length).toBeGreaterThan(0);
      expect(subject.settled()).toStrictEqual(GOAL);
    });

    it('ends exactly on the goal in human mode too', async () => {
      const subject = rig({ landingLagMs: 40 });

      await subject.lead();
      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.settled()).toStrictEqual(GOAL);
    });

    it('reads the position back after the scrollTo and applies it again when a late tick moved it', async () => {
      const lagMs = constants.WHEEL_SETTLE_RESERVE_MS + 20;
      const subject = rig({ landingLagMs: lagMs });

      await subject.lead(CHAIN, GOAL, deadlineMs);
      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.finishes.length).toBeGreaterThan(1);
      expect(subject.finishes.length).toBeLessThanOrEqual(2);
      expect(subject.settled()).toStrictEqual(GOAL);
    });

    it('does not read anything back after a scroll that sent no tick', async () => {
      const subject = rig({ fractions: [] });
      await subject.lead(CHAIN, GOAL, deadlineMs);

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.reads).toStrictEqual([]);
      expect(subject.finishes).toHaveLength(1);
    });

    it('applies the exact position once when the read-back agrees', async () => {
      const subject = rig();
      await subject.lead(CHAIN, GOAL, deadlineMs);

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.finishes).toHaveLength(1);
      expect(subject.reads).toHaveLength(1);
    });

    it('reads back only for the scroll that sent ticks, not for the next one', async () => {
      const subject = rig();
      await subject.lead(CHAIN, GOAL, deadlineMs);
      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.reads).toHaveLength(1);
    });

    it('lets the settle wait for the tick to land but never past the deadline plus two polls', async () => {
      const subject = rig({ landingLagMs: 10_000 });

      await subject.lead(CHAIN, GOAL, deadlineMs);

      expect(subject.clock.now()).toBeLessThanOrEqual(
        deadlineMs + constants.WHEEL_POLL_MS * 2,
      );
    });
  });

  describe('the settle poll', () => {
    it('stops at its bound while the position keeps changing', async () => {
      const subject = rig({ isAlwaysMoving: true, isScrolling: false });

      await subject.lead([], [0, 100]);

      const lastSleepAt = subject.clock.now();
      const bound = constants.WHEEL_SETTLE_MAX_MS + constants.WHEEL_POLL_MS * 2;
      const afterTicks = lastSleepAt - (subject.wheels.at(-1)?.at ?? 0);
      expect(afterTicks).toBeLessThanOrEqual(bound);
    });
  });

  describe('the lookups of the lead', () => {
    it('bounds each lookup by the probe cap and by what is left before the deadline', async () => {
      const roomy = rig();
      await roomy.lead(CHAIN, GOAL, FAR_DEADLINE_MS);
      expect(roomy.lookups).toStrictEqual([
        { call: 'withSession', ms: PROBE_TIMEOUT_MS },
        { call: 'probeElement', ms: PROBE_TIMEOUT_MS },
      ]);

      const tight = rig();
      const leftMs = PROBE_TIMEOUT_MS / 2;
      await tight.lead(CHAIN, GOAL, leftMs);
      expect(tight.lookups).toStrictEqual([
        { call: 'withSession', ms: leftMs },
        { call: 'probeElement', ms: leftMs },
      ]);
    });

    it('bounds the lookups by the probe cap when no deadline limits them', async () => {
      const subject = rig();

      await subject.lead();

      expect(subject.lookups.map((lookup) => lookup.ms)).toStrictEqual([
        PROBE_TIMEOUT_MS,
        PROBE_TIMEOUT_MS,
      ]);
    });

    it('looks up nothing when the window is below the floor of any motion plus the settle reserve', async () => {
      const subject = rig();
      const floorMs =
        constants.MOVE_FLOOR_MS + constants.WHEEL_SETTLE_RESERVE_MS;

      await subject.lead(CHAIN, GOAL, floorMs - 1);

      expect(subject.lookups).toStrictEqual([]);
      expect(subject.wheels).toStrictEqual([]);
    });

    it('looks up when the window is just at the floor', async () => {
      const subject = rig();

      await subject.lead(
        CHAIN,
        GOAL,
        constants.MOVE_FLOOR_MS + constants.WHEEL_SETTLE_RESERVE_MS,
      );

      expect(subject.lookups.length).toBeGreaterThan(0);
    });

    it('ends the lead at once when the replay fails while a lookup is pending', async () => {
      const failure = new Error('blocked');
      const signal = Promise.reject(failure);
      signal.catch(() => undefined);
      const subject = rig({
        isLookupHanging: true,
        isFailed: () => true,
        guard: (promise) => Promise.race([promise, signal]),
      });

      await expect(subject.lead(CHAIN, GOAL, FAR_DEADLINE_MS)).rejects.toBe(
        failure,
      );
    });
  });

  describe('a failure of the replay', () => {
    it('is rethrown and not swallowed', async () => {
      const failure = new Error('blocked');
      let isFailed = false;
      const subject = rig({
        isFailed: () => isFailed,
        guard: (promise) => {
          isFailed = true;
          return promise.then(() => Promise.reject(failure));
        },
      });

      await expect(subject.lead()).rejects.toBe(failure);
    });
  });

  describe('finish', () => {
    it('always ends with the exact scrollTo, even when the lead did nothing', async () => {
      const subject = rig({ fractions: [] });
      await subject.lead();

      await subject.wheeling.finish(subject.page, CHAIN, GOAL);

      expect(subject.finishes).toStrictEqual([
        { chain: CHAIN, position: GOAL },
      ]);
    });

    it('also ends with it after a full wheel run', async () => {
      const subject = rig();
      await subject.lead();

      await subject.wheeling.finish(subject.page, [], [10, 20]);

      expect(subject.finishes).toStrictEqual([
        { chain: [], position: [10, 20] },
      ]);
    });
  });
});
