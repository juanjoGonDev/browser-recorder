// The part of the runtime that moves the page's pointer before an action the
// way a hand does. It keeps the last point of every page in Node, reads the
// visible area through the protocol and moves with Patchright's own mouse:
// nothing runs in the page. Motion is best effort: any error but the failure
// of the replay is swallowed and the action runs as it always did. Plain
// JavaScript inside a string, like the rest of the prelude: no backticks and
// no dollar-brace. Needs the input budget and pointer path preludes.
export const pointerPrelude = String.raw`function createPointing({ context, sleep, now, guard, isFailed }) {
  const positions = new Map();

  // A failure of the replay ends the lead at once; every other error is the
  // motion's own and only means that there is no motion.
  function rethrowFailure(error) {
    if (isFailed()) throw error;
  }

  // The visible area in the page's own coordinates, with no Runtime or
  // Console: the layout viewport is the same with a window or an emulation.
  async function readVisible(page) {
    let session = null;
    try {
      session = await guard(context.newCDPSession(page));
      const { cssLayoutViewport } = await guard(session.send('Page.getLayoutMetrics'));
      return { width: cssLayoutViewport.clientWidth, height: cssLayoutViewport.clientHeight };
    } catch (error) {
      rethrowFailure(error);
      return null;
    } finally {
      await session?.detach().catch(() => {});
    }
  }

  // The box in main-frame coordinates, also for a target inside an iframe.
  async function measure(locator, deadline) {
    try {
      return await guard(locator.boundingBox({ timeout: boundedMs(BOX_TIMEOUT_MS, deadline, now) }));
    } catch (error) {
      rethrowFailure(error);
      return null;
    }
  }

  // One move per step, each on its own time slice, so a slow call does not
  // stretch the whole path. Inside a window, a call that outlasts its slice
  // skips the moves it is already late for, and the last move, the target, is
  // always sent; without one, every move is sent, so a seed gives one path.
  async function runMoves(page, plan, isWindowed) {
    const startedAt = now();
    const last = plan.moves.length - 1;
    let index = 0;
    while (index <= last) {
      await guard(page.mouse.move(plan.moves[index].x, plan.moves[index].y));
      const wait = startedAt + (index + 1) * plan.stepMs - now();
      if (wait > 0) await guard(sleep(wait));
      const due = isWindowed ? Math.floor((now() - startedAt) / plan.stepMs) : 0;
      index = Math.max(index + 1, Math.min(due, last));
    }
  }

  // Moves the page's pointer to an inner point of the box. Null when there is
  // no motion: the area is unknown, nothing is visible, or no time is left.
  async function glide(page, box, { random, deadline, canOvershoot, slowdown }) {
    const visible = await readVisible(page);
    if (visible === null) return null;
    const plan = planPath({ start: positions.get(page) ?? null, box, visible, canOvershoot, slowdown }, random);
    const fitted = plan === null ? null : fitPath(plan, deadline === null ? null : deadline - now());
    if (fitted === null) return null;
    try {
      await runMoves(page, fitted, deadline !== null);
    } catch (error) {
      rethrowFailure(error);
      positions.delete(page);
      return null;
    }
    positions.set(page, fitted.target);
    return fitted.target;
  }

  // The point is kept only while it is still inside the box, because a box
  // that moved or is covered would turn it into a miss. A trial then proves
  // the point can be acted on without acting.
  async function settle(locator, target, { deadline, trial }) {
    const page = locator.page();
    const box = await measure(locator, deadline);
    if (box === null) return { position: null };
    if (!isWithin(target, box, EDGE_GUARD_PX)) {
      positions.set(page, centreOf(box));
      return { position: null };
    }
    const position = { x: target.x - box.x, y: target.y - box.y };
    if (trial === null) return { position };
    try {
      await guard(trial({ position, timeout: boundedMs(TRIAL_TIMEOUT_MS, deadline, now) }));
      return { position };
    } catch (error) {
      rethrowFailure(error);
      positions.set(page, centreOf(box));
      return { position: null };
    }
  }

  // The approach before an action: the position to act at, or null when the
  // action should run as it always did.
  async function lead(locator, { random, deadline, canOvershoot, trial }) {
    const box = await measure(locator, deadline);
    if (box === null) return { position: null };
    const target = await glide(locator.page(), box, { random, deadline, canOvershoot, slowdown: 1 });
    if (target === null) {
      positions.set(locator.page(), centreOf(box));
      return { position: null };
    }
    return settle(locator, target, { deadline, trial });
  }

  // The carry of a drag: slower, never overshooting, to a point of the drop box.
  async function carry(locator, { random, deadline }) {
    const box = await measure(locator, deadline);
    if (box === null) return null;
    const target = await glide(locator.page(), box, { random, deadline, canOvershoot: false, slowdown: DRAG_SLOWDOWN });
    if (target === null) return null;
    return (await settle(locator, target, { deadline, trial: null })).position;
  }

  return { lead, carry, glide, measure, visibleOf: readVisible, stateOf: (page) => positions.get(page) };
}
`;
