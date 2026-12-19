import { describe, expect, it } from 'vitest';

import {
  countingRandom,
  loadPointerPathPrelude,
  seededRandom,
} from '../../support/load-input-preludes.ts';
import type {
  Box,
  PathPlan,
  PathSpec,
  Point,
  Visible,
} from '../../support/load-input-preludes.ts';

const {
  planPath,
  fitPath,
  pathSteps,
  easeInOutCubic,
  centreOf,
  isWithin,
  constants,
} = loadPointerPathPrelude();

const VISIBLE: Visible = { width: 1280, height: 720 };
const BOX: Box = { x: 900, y: 400, width: 120, height: 40 };
const FAR_START: Point = { x: 60, y: 90 };
const SEEDS = Array.from({ length: 200 }, (_, seed) => seed + 1);
const NO_SLOWDOWN = 1;
// Independent axes correlate by chance within about 1/sqrt(200).
const MAX_AXIS_CORRELATION = 0.3;
const MIN_PER_QUADRANT = 20;
const GOLDEN_RATIO_32 = 0x9e3779b1;
const WARM_UP_DRAWS = 8;

function spec(overrides: Partial<PathSpec> = {}): PathSpec {
  return {
    start: FAR_START,
    box: BOX,
    visible: VISIBLE,
    canOvershoot: false,
    slowdown: NO_SLOWDOWN,
    ...overrides,
  };
}

function plan(seed: number, overrides: Partial<PathSpec> = {}): PathPlan {
  const result = planPath(spec(overrides), seededRandom(seed));
  if (result === null) throw new Error('expected a motion plan');
  return result;
}

const isInside = (point: Point, box: Box): boolean =>
  point.x > box.x &&
  point.x < box.x + box.width &&
  point.y > box.y &&
  point.y < box.y + box.height;

/** Distance of a point from the straight line through two points. */
function lineDeviation(point: Point, from: Point, to: Point): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return (
    Math.abs(dy * point.x - dx * point.y + to.x * from.y - to.y * from.x) /
    Math.hypot(dx, dy)
  );
}

function fitInto(plan: PathPlan, windowMs: number): PathPlan {
  const result = fitPath(plan, windowMs);
  if (result === null) throw new Error('expected the plan to fit');
  return result;
}

const distance = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

describe('src/script-generation/domain/pointer-path-prelude.ts', () => {
  describe('the end point', () => {
    it('is strictly inside the box and away from its border for every seed', () => {
      const inset = constants.INNER_MARGIN_RATIO;
      for (const seed of SEEDS) {
        const { target } = plan(seed);
        expect(isInside(target, BOX)).toBe(true);
        expect(target.x).toBeGreaterThanOrEqual(BOX.x + BOX.width * inset);
        expect(target.x).toBeLessThanOrEqual(BOX.x + BOX.width * (1 - inset));
        expect(target.y).toBeGreaterThanOrEqual(BOX.y + BOX.height * inset);
        expect(target.y).toBeLessThanOrEqual(BOX.y + BOX.height * (1 - inset));
      }
    });

    it('is not the centre by default and varies with the seed', () => {
      const centre = { x: BOX.x + BOX.width / 2, y: BOX.y + BOX.height / 2 };
      const targets = SEEDS.map((seed) => plan(seed).target);
      const offCentre = targets.filter((point) => distance(point, centre) > 1);
      expect(offCentre.length).toBeGreaterThan(SEEDS.length * 0.9);
      expect(new Set(targets.map((point) => point.x)).size).toBeGreaterThan(
        100,
      );
    });

    // The test generator's first draws move in step with a small seed, which
    // would correlate any two draws: mix the seed and skip a few values.
    const independentTargets = (): Point[] =>
      SEEDS.map((seed) => {
        const random = seededRandom(Math.imul(seed, GOLDEN_RATIO_32) >>> 0);
        for (let skipped = 0; skipped < WARM_UP_DRAWS; skipped += 1) random();
        const result = planPath(spec(), random);
        if (result === null) throw new Error('expected a motion plan');
        return result.target;
      });

    it('does not lie on a diagonal band: x and y vary independently', () => {
      const targets = independentTargets();
      const meanOf = (values: readonly number[]): number =>
        values.reduce((total, value) => total + value, 0) / values.length;
      const xs = targets.map((point) => (point.x - BOX.x) / BOX.width);
      const ys = targets.map((point) => (point.y - BOX.y) / BOX.height);
      const meanX = meanOf(xs);
      const meanY = meanOf(ys);
      const covariance = meanOf(
        xs.map((x, index) => (x - meanX) * ((ys[index] ?? 0) - meanY)),
      );
      const spread = (values: readonly number[], mean: number): number =>
        Math.sqrt(meanOf(values.map((value) => (value - mean) ** 2)));
      const correlation = covariance / (spread(xs, meanX) * spread(ys, meanY));

      expect(Math.abs(correlation)).toBeLessThan(MAX_AXIS_CORRELATION);
    });

    it('reaches the corners of the inner region that a shared draw never reached', () => {
      const targets = independentTargets();
      const midX = BOX.x + BOX.width / 2;
      const midY = BOX.y + BOX.height / 2;
      const inQuadrant = (isRight: boolean, isLower: boolean): number =>
        targets.filter(
          (point) => point.x > midX === isRight && point.y > midY === isLower,
        ).length;

      for (const isRight of [true, false]) {
        for (const isLower of [true, false]) {
          expect(inQuadrant(isRight, isLower)).toBeGreaterThan(
            MIN_PER_QUADRANT,
          );
        }
      }
    });

    it('is the last move of a path without overshoot', () => {
      for (const seed of SEEDS) {
        const result = plan(seed);
        expect(result.moves.at(-1)).toStrictEqual(result.target);
      }
    });

    it('stays inside the part of the box that is visible', () => {
      const edge = constants.EDGE_GUARD_PX;
      const partlyOff: Box = { x: -50, y: 300, width: 200, height: 60 };
      for (const seed of SEEDS) {
        const { target } = plan(seed, { box: partlyOff });
        expect(isInside(target, partlyOff)).toBe(true);
        expect(target.x).toBeGreaterThanOrEqual(edge);
      }
    });

    it('does not exist for a box outside the visible area, and still draws', () => {
      const offscreen: Box = { x: 2000, y: 300, width: 100, height: 40 };
      const counted = countingRandom(seededRandom(3));

      const result = planPath(spec({ box: offscreen }), counted.random);

      expect(result).toBeNull();
      expect(counted.draws()).toBe(constants['PATH_DRAWS']);
    });
  });

  describe('the path', () => {
    it('is curved: it leaves the straight line by a visible amount for every seed', () => {
      for (const seed of SEEDS) {
        const result = plan(seed);
        const deviation = Math.max(
          ...result.moves.map((move) =>
            lineDeviation(move, result.start, result.target),
          ),
        );
        expect(deviation).toBeGreaterThan(5);
      }
    });

    it('gets more steps for a longer distance and is clamped at both ends', () => {
      const lengths = [100, 300, 700, 1200].map(
        (reach) =>
          plan(5, { start: { x: BOX.x - reach, y: BOX.y + 20 } }).moves.length,
      );
      expect(lengths).toStrictEqual([...lengths].sort((a, b) => a - b));
      expect(new Set(lengths).size).toBeGreaterThan(2);
      expect(pathSteps(0)).toBe(constants['PATH_MIN_STEPS']);
      expect(pathSteps(600)).toBe(Math.round(600 / constants.PATH_PX_PER_STEP));
      expect(pathSteps(1_000_000)).toBe(constants['PATH_MAX_STEPS']);
    });

    it('starts from the given point and from a visible random one without it', () => {
      const edge = constants.EDGE_GUARD_PX;
      expect(plan(9).start).toStrictEqual(FAR_START);
      const starts = SEEDS.map((seed) => plan(seed, { start: null }).start);
      for (const start of starts) {
        expect(start.x).toBeGreaterThanOrEqual(edge);
        expect(start.x).toBeLessThanOrEqual(VISIBLE.width - edge);
        expect(start.y).toBeGreaterThanOrEqual(edge);
        expect(start.y).toBeLessThanOrEqual(VISIBLE.height - edge);
        expect(start).not.toStrictEqual(
          planPath(spec({ start }), seededRandom(1))?.target,
        );
      }
      expect(new Set(starts.map((start) => start.y)).size).toBeGreaterThan(100);
    });

    it('keeps every move inside the visible area, even from a corner', () => {
      const edge = constants.EDGE_GUARD_PX;
      for (const seed of SEEDS) {
        const result = plan(seed, {
          start: { x: 1, y: VISIBLE.height - 1 },
          canOvershoot: true,
        });
        for (const move of result.moves) {
          expect(move.x).toBeGreaterThanOrEqual(edge);
          expect(move.x).toBeLessThanOrEqual(VISIBLE.width - edge);
          expect(move.y).toBeGreaterThanOrEqual(edge);
          expect(move.y).toBeLessThanOrEqual(VISIBLE.height - edge);
        }
      }
    });

    it('starts its straight last stretch inside the box, close to the target', () => {
      const reach = constants.FINAL_APPROACH_MAX_PX;
      for (const seed of SEEDS) {
        const result = plan(seed);
        expect(isInside(result.entry, BOX)).toBe(true);
        expect(distance(result.entry, result.target)).toBeLessThanOrEqual(
          reach + 1e-9,
        );
        expect(distance(result.entry, result.target)).toBeGreaterThan(0);
      }
    });

    it('is one step for a pointer already on the target', () => {
      const centre = { x: BOX.x + 60, y: BOX.y + 20 };
      const result = plan(4, { start: centre });
      expect(result.moves.length).toBeLessThanOrEqual(constants.PATH_MIN_STEPS);
      expect(result.moves.at(-1)).toStrictEqual(result.target);
    });
  });

  describe('the overshoot', () => {
    const longStart: Point = { x: 20, y: 100 };
    const overshootOf = (result: PathPlan): number => {
      const reach = distance(result.start, result.target);
      return (
        Math.max(
          0,
          ...result.moves.map((move) => distance(result.start, move)),
        ) - reach
      );
    };

    it('happens for some seeds and not others on a long move, and ends on the target', () => {
      const plans = SEEDS.map((seed) =>
        plan(seed, { start: longStart, canOvershoot: true }),
      );
      const overshooting = plans.filter(
        (result) => overshootOf(result) >= constants.OVERSHOOT_MIN_PX,
      );
      expect(overshooting.length).toBeGreaterThan(20);
      expect(overshooting.length).toBeLessThan(SEEDS.length - 20);
      for (const result of plans) {
        expect(result.moves.at(-1)).toStrictEqual(result.target);
      }
    });

    it('turns inside the box, past the target', () => {
      for (const seed of SEEDS) {
        const result = plan(seed, { start: longStart, canOvershoot: true });
        const farthest = result.moves.reduce((best, move) =>
          distance(result.start, move) > distance(result.start, best)
            ? move
            : best,
        );
        expect(isInside(farthest, BOX)).toBe(true);
      }
    });

    it('never happens for a short move or when it is not allowed', () => {
      const shortReach = constants.OVERSHOOT_MIN_DISTANCE_PX - 100;
      for (const seed of SEEDS) {
        const short = plan(seed, {
          start: { x: BOX.x - shortReach, y: BOX.y + 20 },
          canOvershoot: true,
        });
        expect(overshootOf(short)).toBeLessThan(1);
        const forbidden = plan(seed, { start: longStart });
        expect(overshootOf(forbidden)).toBeLessThan(1);
      }
    });
  });

  describe('the draws', () => {
    it('are always PATH_DRAWS, whatever the geometry, the start or the overshoot', () => {
      const geometries: Partial<PathSpec>[] = [
        {},
        { start: null },
        { start: { x: BOX.x + 60, y: BOX.y + 20 } },
        { start: { x: 20, y: 100 }, canOvershoot: true },
        { box: { x: 10, y: 10, width: 30, height: 12 } },
      ];
      for (const overrides of geometries) {
        const counted = countingRandom(seededRandom(11));
        planPath(spec(overrides), counted.random);
        expect(counted.draws()).toBe(constants['PATH_DRAWS']);
      }
    });

    it('give the same plan for the same values and another for a different seed', () => {
      expect(plan(21)).toStrictEqual(plan(21));
      expect(plan(21)).not.toStrictEqual(plan(22));
    });
  });

  describe('the duration', () => {
    it('grows with the distance and shrinks with the width, inside its bounds', () => {
      const near = plan(5, { start: { x: BOX.x - 80, y: BOX.y } });
      const far = plan(5, { start: { x: BOX.x - 800, y: BOX.y } });
      expect(far.durationMs).toBeGreaterThan(near.durationMs);
      const narrow = plan(5, { box: { ...BOX, width: 12, height: 12 } });
      const wide = plan(5, { box: { ...BOX, width: 400, height: 300 } });
      expect(narrow.durationMs).toBeGreaterThan(wide.durationMs);
      for (const seed of SEEDS) {
        const { durationMs } = plan(seed);
        expect(durationMs).toBeGreaterThanOrEqual(constants.MOVE_MIN_MS * 0.8);
        expect(durationMs).toBeLessThanOrEqual(constants.MOVE_MAX_MS * 1.2);
      }
    });

    it('is slower while a button is held by the drag slowdown, and splits evenly per move', () => {
      const free = plan(8);
      const carried = plan(8, { slowdown: constants.DRAG_SLOWDOWN });
      expect(carried.durationMs).toBeCloseTo(
        free.durationMs * constants.DRAG_SLOWDOWN,
        6,
      );
      expect(free.stepMs * free.moves.length).toBeCloseTo(free.durationMs, 6);
    });
  });

  describe('fitting a window', () => {
    const natural = plan(8);

    it('keeps the natural duration without a window or with a long one', () => {
      expect(fitPath(natural, null)).toStrictEqual(natural);
      expect(fitPath(natural, natural.durationMs + 500)).toStrictEqual(natural);
    });

    it('compresses proportionally into a shorter window, with fewer steps', () => {
      const window = 200;
      const fitted = fitInto(natural, window);
      expect(fitted.durationMs).toBeCloseTo(window, 6);
      expect(fitted.moves).toHaveLength(
        Math.floor(window / constants.STEP_FLOOR_MS),
      );
      expect(fitted.stepMs).toBeCloseTo(window / fitted.moves.length, 6);
      expect(fitted.stepMs).toBeGreaterThanOrEqual(constants.STEP_FLOOR_MS);
      expect(fitted.moves.at(-1)).toStrictEqual(natural.moves.at(-1));
      for (const move of fitted.moves) {
        expect(natural.moves).toContainEqual(move);
      }
    });

    it('keeps every move when the window leaves each of them a full step', () => {
      const window = natural.moves.length * constants.STEP_FLOOR_MS;
      const fitted = fitInto(natural, window);
      expect(fitted.moves).toStrictEqual(natural.moves);
      expect(fitted.durationMs).toBeCloseTo(
        Math.min(window, natural.durationMs),
        6,
      );
    });

    it('gives nothing below the floor and for an empty or negative window', () => {
      const floor = constants.MOVE_FLOOR_MS;
      expect(fitPath(natural, floor - 1)).toBeNull();
      expect(fitPath(natural, 0)).toBeNull();
      expect(fitPath(natural, -50)).toBeNull();
      expect(fitPath(natural, floor)?.durationMs).toBeCloseTo(floor, 6);
    });
  });

  describe('the speed along a move', () => {
    const stepLengths = (path: PathPlan): number[] =>
      path.moves.map((move, index) =>
        distance(path.moves[index - 1] ?? path.start, move),
      );

    it.each([1, 2, 3, 4, 5])(
      'is slower at both ends than in the middle of a far move, for seed %i',
      (seed) => {
        const steps = stepLengths(plan(seed));
        const quarter = Math.floor(steps.length / 4);
        const middle = steps.slice(quarter, steps.length - quarter);
        const mean = (values: readonly number[]): number =>
          values.reduce((total, value) => total + value, 0) / values.length;

        expect(steps.length).toBeGreaterThan(constants.PATH_MIN_STEPS);
        expect(mean(steps.slice(0, quarter))).toBeLessThan(mean(middle));
        expect(mean(steps.slice(steps.length - quarter))).toBeLessThan(
          mean(middle),
        );
      },
    );
  });

  it('eases in and out of a move', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25);
    expect(easeInOutCubic(0.75)).toBeGreaterThan(0.75);
  });

  it('finds the centre of a box', () => {
    expect(centreOf({ x: 10, y: 20, width: 100, height: 40 })).toStrictEqual({
      x: 60,
      y: 40,
    });
    expect(centreOf({ x: -5, y: 0, width: 10, height: 2 })).toStrictEqual({
      x: 0,
      y: 1,
    });
  });

  it('tells whether a point is inside a box by a margin', () => {
    const box = { x: 100, y: 100, width: 50, height: 20 };
    expect(isWithin({ x: 125, y: 110 }, box, 2)).toBe(true);
    expect(isWithin({ x: 101, y: 110 }, box, 2)).toBe(false);
    expect(isWithin({ x: 125, y: 119 }, box, 2)).toBe(false);
    expect(isWithin({ x: 101, y: 110 }, box, 0)).toBe(true);
    expect(isWithin({ x: 99, y: 110 }, box, 0)).toBe(false);
  });
});
