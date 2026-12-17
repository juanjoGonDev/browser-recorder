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
  const rethrowFailure = (error) => rethrowIfFailed(error, isFailed);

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
  async function measure(locator, deadline, capMs = BOX_TIMEOUT_MS) {
    try {
      return await guard(locator.boundingBox({ timeout: boundedMs(capMs, deadline, now) }));
    } catch (error) {
      rethrowFailure(error);
      return null;
    }
  }

  // One move per step, each on its own time slice, so a slow call does not
  // stretch the whole path. Inside a window, a call that outlasts its slice
  // skips the moves it is already late for, and the last move, the target, is
  // always sent; without one, every move is sent, so a seed gives one path.
  async function runMoves(page, plan, { isWindowed, signal }) {
    const startedAt = now();
    const last = plan.moves.length - 1;
    let index = 0;
    while (index <= last) {
      ensureLeadRuns(signal);
      await guard(page.mouse.move(plan.moves[index].x, plan.moves[index].y));
      const wait = startedAt + (index + 1) * plan.stepMs - now();
      if (wait > 0) await guard(sleep(wait));
      const due = isWindowed ? Math.floor((now() - startedAt) / plan.stepMs) : 0;
      index = Math.max(index + 1, Math.min(due, last));
    }
  }

  // One direct move to the target: for a window that cannot hold the floor of a
  // motion, when the pointer still has to be over the spot.
  async function jump(page, target, signal) {
    try {
      ensureLeadRuns(signal);
      await guard(page.mouse.move(target.x, target.y));
    } catch (error) {
      rethrowFailure(error);
      positions.delete(page);
      return null;
    }
    positions.set(page, target);
    return target;
  }

  async function travel(page, fitted, flow) {
    try {
      await runMoves(page, fitted, flow);
    } catch (error) {
      rethrowFailure(error);
      positions.delete(page);
      return null;
    }
    positions.set(page, fitted.target);
    return fitted.target;
  }

  // Moves the page's pointer to an inner point of the box. Null when there is
  // no motion: the area is unknown, nothing is visible, or no time is left. A
  // caller that already read the visible area hands it in, and nothing is read.
  // A caller that needs the pointer over the box whatever the window may let
  // the motion shrink to one direct move (canJump) once the window is below
  // the floor of any path.
  async function glide(page, box, options) {
    const { random, deadline, canOvershoot, slowdown, signal } = options;
    const visible = options.visible ?? (await readVisible(page));
    if (visible === null) return null;
    const plan = planPath({ start: positions.get(page) ?? null, box, visible, canOvershoot, slowdown }, random);
    const fitted = plan === null ? null : fitPath(plan, deadline === null ? null : deadline - now());
    if (fitted !== null) return travel(page, fitted, { isWindowed: deadline !== null, signal });
    return plan !== null && options.canJump === true ? jump(page, plan.target, signal) : null;
  }

  // The point is kept only while it is still inside the box, because a box
  // that moved or is covered would turn it into a miss. A trial then proves
  // the point can be acted on without acting.
  async function settle(locator, target, { deadline, trial, isPointerMoved }) {
    const page = locator.page();
    const box = await measure(locator, deadline);
    if (box === null) return { position: null };
    if (!isWithin(target, box, EDGE_GUARD_PX)) {
      if (isPointerMoved) positions.set(page, centreOf(box));
      return { position: null };
    }
    const position = { x: target.x - box.x, y: target.y - box.y };
    if (trial === null) return { position };
    const trialCapMs = deadline === null ? UNWINDOWED_TRIAL_TIMEOUT_MS : TRIAL_TIMEOUT_MS;
    try {
      await guard(trial({ position, timeout: boundedMs(trialCapMs, deadline, now) }));
      return { position };
    } catch (error) {
      rethrowFailure(error);
      if (isPointerMoved) positions.set(page, centreOf(box));
      return { position: null };
    }
  }

  // The approach before an action: the position to act at, or null when the
  // action should run as it always did. An action that sends no mouse event
  // (a select) leaves the pointer where the approach put it; any other plain
  // action ends at the centre of the box, or somewhere unknown when the box
  // was never measured. A window below the floor of any motion measures
  // nothing and opens no session.
  async function lead(locator, { random, deadline, canOvershoot, trial, isPointerMoved = true, signal }) {
    if (deadline !== null && deadline - now() < MOVE_FLOOR_MS) {
      if (isPointerMoved) positions.delete(locator.page());
      return { position: null };
    }
    const box = await measure(locator, deadline);
    if (box === null) return { position: null };
    const page = locator.page();
    const target = await glide(page, box, { random, deadline, canOvershoot, slowdown: 1, signal });
    if (target === null) {
      if (isPointerMoved) positions.set(page, centreOf(box));
      return { position: null };
    }
    return settle(locator, target, { deadline, trial, isPointerMoved });
  }

  // The carry of a drag: slower, never overshooting, to a point of the drop box.
  // Without a point the plain hover that follows ends at the centre of the box.
  async function carry(locator, { random, deadline }) {
    const box = await measure(locator, deadline);
    if (box === null) {
      positions.delete(locator.page());
      return null;
    }
    const page = locator.page();
    const target = await glide(page, box, { random, deadline, canOvershoot: false, slowdown: DRAG_SLOWDOWN });
    if (target === null) {
      positions.set(page, centreOf(box));
      return null;
    }
    return (await settle(locator, target, { deadline, trial: null, isPointerMoved: true })).position;
  }

  // Where the pointer is after a plain action ended on the centre of this box:
  // the drag of the engine moves it there. This is bookkeeping after the
  // action, so the lookup is short: a box that is not there any more was
  // removed by the page in response, and waiting for it would hold the next step.
  async function rest(locator, deadline) {
    const box = await measure(locator, deadline, AFTER_ACTION_LOOKUP_MS);
    if (box === null) positions.delete(locator.page());
    else positions.set(locator.page(), centreOf(box));
  }

  return { lead, carry, rest, glide, measure, visibleOf: readVisible, stateOf: (page) => positions.get(page) };
}
`;
