// The geometry of a human pointer move, as pure functions: no browser, no
// clock, no randomness of its own (the draws come in as a function). Plain
// JavaScript inside a string, like the rest of the prelude: no backticks and
// no dollar-brace. Needs the input budget prelude (clamp, lerp, fitFactor).
export const pointerPathPrelude = String.raw`const PATH_PX_PER_STEP = 12;
const PATH_MIN_STEPS = 8;
const PATH_MAX_STEPS = 60;
const MOVE_BASE_MS = 120;
const MOVE_MS_PER_BIT = 90;
const MOVE_MIN_MS = 150;
const MOVE_MAX_MS = 900;
const MOVE_JITTER = 0.15;
const CONTROL_SPREAD_RATIO = 0.3;
const CONTROL_SPREAD_MAX_PX = 200;
const CONTROL_SPREAD_MIN_SHARE = 0.3;
const FINAL_APPROACH_MAX_PX = 30;
const BOX_EXIT_RATIO = 0.9;
const OVERSHOOT_MIN_DISTANCE_PX = 300;
const OVERSHOOT_CHANCE = 0.5;
const OVERSHOOT_RATIO_MIN = 0.03;
const OVERSHOOT_RATIO_MAX = 0.08;
const OVERSHOOT_MIN_PX = 4;
const CORRECTION_STEPS = 4;
const INNER_MARGIN_RATIO = 0.2;
const EDGE_GUARD_PX = 2;
const ARC_SAMPLES = 64;
const PATH_DRAWS = 12;
const DRAG_SLOWDOWN = 1.3;
const CONTROL_ALONG_NEAR = [0.2, 0.4];
const CONTROL_ALONG_FAR = [0.6, 0.8];
const MIDDLE = 0.5;
const MIDDLE_SPAN = 2;
const BEZIER_ORDER = 3;
const DRAW_TARGET_X = [0, 1];
const DRAW_TARGET_Y = [10, 11];
const DRAW_NEAR_ALONG = 2;
const DRAW_NEAR_SPREAD = 3;
const DRAW_FAR_ALONG = 4;
const DRAW_FAR_SPREAD = 5;
const DRAW_JITTER = 7;
const DRAW_ORIGIN_X = 8;
const DRAW_ORIGIN_Y = 9;
const DRAW_OVERSHOOT = 6;

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function distanceBetween(from, to) {
  return Math.hypot(to.x - from.x, to.y - from.y);
}

function pathSteps(distance) {
  return clamp(Math.round(distance / PATH_PX_PER_STEP), PATH_MIN_STEPS, PATH_MAX_STEPS);
}

function centreOf(box) {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// Whether a point is inside a box, at least margin away from its border.
function isWithin(point, box, margin) {
  return (
    point.x >= box.x + margin &&
    point.x <= box.x + box.width - margin &&
    point.y >= box.y + margin &&
    point.y <= box.y + box.height - margin
  );
}

function clampToVisible(point, visible) {
  return {
    x: clamp(point.x, EDGE_GUARD_PX, visible.width - EDGE_GUARD_PX),
    y: clamp(point.y, EDGE_GUARD_PX, visible.height - EDGE_GUARD_PX),
  };
}

// The part of the box a pointer may end in: inset from its border and inside
// the visible area. Null when none of the box is visible enough.
function innerRegion(box, visible) {
  const left = Math.max(box.x + box.width * INNER_MARGIN_RATIO, EDGE_GUARD_PX);
  const right = Math.min(box.x + box.width * (1 - INNER_MARGIN_RATIO), visible.width - EDGE_GUARD_PX);
  const top = Math.max(box.y + box.height * INNER_MARGIN_RATIO, EDGE_GUARD_PX);
  const bottom = Math.min(box.y + box.height * (1 - INNER_MARGIN_RATIO), visible.height - EDGE_GUARD_PX);
  if (left >= right || top >= bottom) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// Triangular on each axis, with two draws of its own per axis: mostly near
// the middle, never on the border of the region, and x and y independent.
function innerPoint(region, xDraws, yDraws) {
  return {
    x: region.x + region.width * ((xDraws[0] + xDraws[1]) / MIDDLE_SPAN),
    y: region.y + region.height * ((yDraws[0] + yDraws[1]) / MIDDLE_SPAN),
  };
}

function exitOnAxis(from, step, { low, size }) {
  if (step > 0) return (low + size - from) / step;
  if (step < 0) return (low - from) / step;
  return Infinity;
}

// How far a ray from a point inside a box goes before it leaves the box.
function rayExit(origin, direction, box) {
  return Math.min(
    exitOnAxis(origin.x, direction.x, { low: box.x, size: box.width }),
    exitOnAxis(origin.y, direction.y, { low: box.y, size: box.height }),
  );
}

function unitFrom(from, to) {
  const length = distanceBetween(from, to);
  if (length === 0) return null;
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

// The straight last stretch starts inside the box, so the slow tail of the
// move and any overshoot stay over the target itself.
function entryPoint(start, target, box) {
  const direction = unitFrom(target, start);
  if (direction === null) return target;
  const reach = Math.min(
    FINAL_APPROACH_MAX_PX,
    distanceBetween(start, target),
    rayExit(target, direction, box) * BOX_EXIT_RATIO,
  );
  return { x: target.x + direction.x * reach, y: target.y + direction.y * reach };
}

function controlPoint(from, to, { along, spreadDraw }) {
  const length = distanceBetween(from, to);
  const sideways = unitFrom(from, to) ?? { x: 0, y: 0 };
  const sign = spreadDraw < MIDDLE ? -1 : 1;
  const share = lerp(CONTROL_SPREAD_MIN_SHARE, 1, Math.abs(MIDDLE_SPAN * spreadDraw - 1));
  const offset = sign * share * Math.min(CONTROL_SPREAD_RATIO * length, CONTROL_SPREAD_MAX_PX);
  return {
    x: lerp(from.x, to.x, along) - sideways.y * offset,
    y: lerp(from.y, to.y, along) + sideways.x * offset,
  };
}

function bezierAt(points, t) {
  const [a, b, c, d] = points;
  const mix = (axis) =>
    Math.pow(1 - t, BEZIER_ORDER) * a[axis] +
    BEZIER_ORDER * Math.pow(1 - t, 2) * t * b[axis] +
    BEZIER_ORDER * (1 - t) * t * t * c[axis] +
    t * t * t * d[axis];
  return { x: mix('x'), y: mix('y') };
}

// The curve from the start to the entry, then the straight stretch to the end.
function routeOf({ start, entry, end }, draws) {
  const control1 = controlPoint(start, entry, {
    along: lerp(CONTROL_ALONG_NEAR[0], CONTROL_ALONG_NEAR[1], draws[DRAW_NEAR_ALONG]),
    spreadDraw: draws[DRAW_NEAR_SPREAD],
  });
  const control2 = controlPoint(start, entry, {
    along: lerp(CONTROL_ALONG_FAR[0], CONTROL_ALONG_FAR[1], draws[DRAW_FAR_ALONG]),
    spreadDraw: draws[DRAW_FAR_SPREAD],
  });
  const route = [];
  for (let sample = 0; sample <= ARC_SAMPLES; sample += 1) {
    route.push(bezierAt([start, control1, control2, entry], sample / ARC_SAMPLES));
  }
  route.push(end);
  return route;
}

// Positions at arc length L * ease(i / count): slow at both ends.
function sampleRoute(route, count) {
  const lengths = [0];
  for (let at = 1; at < route.length; at += 1) {
    lengths.push(lengths[at - 1] + distanceBetween(route[at - 1], route[at]));
  }
  const total = lengths[lengths.length - 1];
  const moves = [];
  let segment = 1;
  for (let index = 1; index <= count; index += 1) {
    const arc = total * easeInOutCubic(index / count);
    while (segment < route.length - 1 && lengths[segment] < arc) segment += 1;
    const span = lengths[segment] - lengths[segment - 1];
    const share = span === 0 ? 1 : (arc - lengths[segment - 1]) / span;
    moves.push({
      x: lerp(route[segment - 1].x, route[segment].x, share),
      y: lerp(route[segment - 1].y, route[segment].y, share),
    });
  }
  // Rounding must not leave the last move beside the end it aims at.
  moves[moves.length - 1] = { ...route[route.length - 1] };
  return moves;
}

// Long moves may run past the target and come back, but only as far as the
// inner region allows: the turn happens over the target.
function overshootEnd({ start, target, region }, draws, isAllowed) {
  const direction = unitFrom(start, target);
  const reach = distanceBetween(start, target);
  const isChosen = isAllowed && reach >= OVERSHOOT_MIN_DISTANCE_PX && draws[DRAW_OVERSHOOT] < OVERSHOOT_CHANCE;
  if (!isChosen || direction === null) return null;
  const ratio = lerp(OVERSHOOT_RATIO_MIN, OVERSHOOT_RATIO_MAX, draws[DRAW_OVERSHOOT] / OVERSHOOT_CHANCE);
  const length = Math.min(ratio * reach, rayExit(target, direction, region));
  if (length < OVERSHOOT_MIN_PX) return null;
  return { x: target.x + direction.x * length, y: target.y + direction.y * length };
}

function correctionMoves(from, to) {
  const moves = [];
  for (let step = 1; step <= CORRECTION_STEPS; step += 1) {
    const share = step / CORRECTION_STEPS;
    moves.push({ x: lerp(from.x, to.x, share), y: lerp(from.y, to.y, share) });
  }
  moves[moves.length - 1] = { ...to };
  return moves;
}

// Fitts's law: a farther or smaller target takes longer, with a little jitter.
function naturalDuration({ distance, box, slowdown }, jitterDraw) {
  const width = Math.max(Math.min(box.width, box.height), 1);
  const bits = Math.log2(1 + distance / width);
  const base = clamp(MOVE_BASE_MS + MOVE_MS_PER_BIT * bits, MOVE_MIN_MS, MOVE_MAX_MS);
  return base * (1 + MOVE_JITTER * (MIDDLE_SPAN * jitterDraw - 1)) * slowdown;
}

// A fixed number of draws whatever the geometry, so one plan never shifts
// the values of another. Null when the box has no visible inner point.
function planPath({ start, box, visible, canOvershoot, slowdown }, random) {
  const draws = Array.from({ length: PATH_DRAWS }, () => random());
  const region = innerRegion(box, visible);
  if (region === null) return null;
  const origin = start ?? {
    x: lerp(EDGE_GUARD_PX, visible.width - EDGE_GUARD_PX, draws[DRAW_ORIGIN_X]),
    y: lerp(EDGE_GUARD_PX, visible.height - EDGE_GUARD_PX, draws[DRAW_ORIGIN_Y]),
  };
  const target = innerPoint(region, DRAW_TARGET_X.map((at) => draws[at]), DRAW_TARGET_Y.map((at) => draws[at]));
  const entry = entryPoint(origin, target, box);
  const turn = overshootEnd({ start: origin, target, region }, draws, canOvershoot);
  const reach = distanceBetween(origin, target);
  const steps = reach === 0 ? 1 : pathSteps(reach);
  const route = routeOf({ start: origin, entry, end: turn ?? target }, draws);
  const approach = reach === 0 ? [target] : sampleRoute(route, steps);
  const moves = (turn === null ? approach : [...approach, ...correctionMoves(turn, target)]).map(
    (move) => clampToVisible(move, visible),
  );
  const durationMs = naturalDuration({ distance: reach, box, slowdown }, draws[DRAW_JITTER]);
  return { start: origin, target, entry, moves, durationMs, stepMs: durationMs / moves.length };
}

// Keeps every share-th move, always ending on the last one.
function thinMoves(moves, count) {
  if (moves.length <= count) return moves;
  return Array.from({ length: count }, (_, index) => moves[Math.ceil(((index + 1) * moves.length) / count) - 1]);
}

// A window that is too short shrinks the move in proportion, with fewer
// steps once a step would be shorter than the floor; one that cannot hold
// even the shortest move gives nothing, and the action runs at once.
function fitPath(plan, windowMs) {
  const durationMs = plan.durationMs * fitFactor(plan.durationMs, windowMs);
  if (durationMs < MOVE_FLOOR_MS) return null;
  const moves = thinMoves(plan.moves, Math.floor(durationMs / STEP_FLOOR_MS));
  return { ...plan, moves, durationMs, stepMs: durationMs / moves.length };
}
`;
