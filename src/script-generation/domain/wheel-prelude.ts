// The part of the runtime that scrolls the way a hand on a mouse wheel does:
// the pointer goes to a point where the wheel reaches the element, ticks follow
// in bursts, and the scroll position is polled in the isolated world. Wheel
// has no completion signal and not every box takes it, so the closing step is
// always the exact isolated-world scrollTo. Wheel is best effort: any error
// but the failure of the replay only means there is no wheel. Plain JavaScript
// inside a string, like the rest of the prelude: no backticks and no
// dollar-brace. Needs the input budget, wheel plan and wheel probe preludes.
export const wheelPrelude = String.raw`function createWheeling({ scrolling, pointing, sleep, now, guard, isFailed }) {
  const call = (where, fn, args) => scrolling.callInWorld(where, fn, args);
  // What the lead of the scroll in progress found: whether a tick was sent,
  // where the settle saw the element last, where a tick still on its way takes
  // it and until when it may land. A lead that was cut short keeps writing into
  // its own record, so its late findings reach no other scroll.
  const freshOutcome = () => ({ hasTicked: false, settledAt: null, landingAt: null, landingDue: null });
  let outcome = freshOutcome();
  const readBackLookupMs = () => WHEEL_READBACK_LOOKUP_MS;
  const isSame = (first, second) => first !== null && second !== null && first[0] === second[0] && first[1] === second[1];

  const waitUntil = (due) => waitUntilTime(due, { sleep, now, guard });

  // Arms the wheel probe and reads where the wheel reaches the target: the
  // page's own scroller when the chain is empty, otherwise the last element.
  async function armTarget(session, chain, lookupMs) {
    const settings = { isPage: chain.length === 0 };
    if (chain.length === 0) {
      const [world] = await scrolling.worldsOf(session);
      const type = 'br-wheel-' + globalThis.crypto.randomUUID();
      await call({ session, world }, armWheelProbe, [type, settings]);
      const probe = { type, worlds: [world], world };
      try {
        return { ...probe, state: await call({ session, world }, readWheelProbe, [type]) };
      } catch (error) {
        await release(session, probe);
        throw error;
      }
    }
    const { type, worlds, states } = await scrolling.probeElement(session, chain, { arm: armWheelProbe, read: readWheelProbe, release: releaseWheelProbe, args: [settings], lookupMs });
    const index = states.findIndex((state) => state.isFound);
    return index < 0 ? null : { type, worlds, world: worlds[index], state: states[index] };
  }

  async function release(session, probe) {
    for (const world of probe.worlds) await call({ session, world }, releaseWheelProbe, [probe.type]).catch(() => {});
  }

  const positionOf = (session, probe) => guard(call({ session, world: probe.world }, readWheelPosition, [probe.type]));

  // The box the probe's fractions are measured against, in main-frame
  // coordinates: the visible area for the page, the element's box otherwise.
  function areaOf(chain, visible, deadline) {
    if (chain.length > 0) return pointing.measure(chain[chain.length - 1], deadline);
    return Promise.resolve({ x: 0, y: 0, width: visible.width, height: visible.height });
  }

  // Ticks are due at their planned time. After each burst the position is read:
  // bursts that move nothing mean this box does not take the wheel. Answers
  // where the element ends once every tick has landed, or null when that is
  // not known (no position, or a box that does not take the wheel).
  // The position the plan starts from is the one the lead read when it began:
  // reading it again would make a busy page spend the time the first tick is
  // due in, and the single tick of a short scroll would be dropped.
  async function sendTicks({ page, session, probe }, { plan, deadline, own, start, signal }) {
    let due = now();
    let seen = start;
    let sent = [0, 0];
    let stalls = 0;
    for (const tick of plan.ticks) {
      due += tick.gapMs;
      await waitUntil(due);
      // The last tick is due at the deadline itself, so only later is late.
      if (deadline !== null && now() > deadline) break;
      // Set before the call returns: a tick in flight may land after the exact
      // scrollTo, and then the read-back has to run. Costs one read-back when
      // the call fails before it sends anything.
      ensureLeadRuns(signal);
      own.hasTicked = true;
      await guard(page.mouse.wheel(tick.dx, tick.dy));
      sent = [sent[0] + tick.dx, sent[1] + tick.dy];
      if (!tick.isBurstEnd) continue;
      const next = await positionOf(session, probe);
      stalls = isSame(next, seen) ? stalls + 1 : 0;
      if (stalls >= WHEEL_STALL_BURSTS) return null;
      seen = next;
    }
    return start === null ? null : [start[0] + sent[0], start[1] + sent[1]];
  }

  // The latest moment a settle poll may start: its own bound, and in a recorded
  // window a poll's time before the deadline, so no poll can end past it. A
  // tick that lands later is the read-back's job.
  function lastPollStart(deadline) {
    const limit = now() + WHEEL_SETTLE_MAX_MS;
    return deadline === null ? limit : Math.min(limit, deadline) - WHEEL_POLL_MS;
  }

  // mouse.wheel returns before Chromium applies the scroll, so the last tick may
  // still be on its way. Waits until the element is where the ticks sent take
  // it; without that point, until the position stops changing. Without a
  // deadline, a position that stays put for the stable window short of the
  // point cannot be reached (a clamped target), so the wait ends there instead
  // of at its bound. In a recorded window the deadline is the bound: waiting
  // for it costs nothing and gives a slow tick all the time there is. Answers
  // where the element was last seen.
  async function settle(session, probe, { deadline, expected }) {
    const limit = lastPollStart(deadline);
    let seen = await positionOf(session, probe);
    let stableSince = now();
    const isStable = () => deadline === null && expected !== null && now() - stableSince >= WHEEL_STABLE_MS;
    while (expected === null || !isSame(seen, expected)) {
      if (now() >= limit || isStable()) return seen;
      await guard(sleep(WHEEL_POLL_MS));
      const next = await positionOf(session, probe);
      if (expected === null && isSame(next, seen)) return next;
      if (!isSame(next, seen)) stableSince = now();
      seen = next;
    }
    return seen;
  }

  // The wheel aims at the goal within what the target can scroll: a tick past
  // its end would chain into the scroller behind it. An axis runs from its
  // start to the start plus the extent; the start is zero, or minus the extent
  // for a right-to-left scroller. The exact scrollTo that closes the step
  // clamps by itself and does the rest.
  function reachableGoal(goal, { min, max }) {
    if (!max) return goal;
    const low = min ?? [0, 0];
    return [clamp(goal[0], low[0], low[0] + max[0]), clamp(goal[1], low[1], low[1] + max[1])];
  }

  // What the wheel needs before it moves: where the element is, the ticks that
  // lead it to the goal, the visible area, the box the pointer goes to and what
  // one protocol call costs on this runner (these calls, timed). The visible
  // area is read here, before the ticks are fitted, so the fit sees the time
  // that is really left, however slow the read. Null when there is nothing to
  // send.
  async function prepare({ page, chain, session, probe }, { goal, random, deadline }) {
    const startedAt = now();
    const here = await positionOf(session, probe);
    if (here === null) return null;
    const reach = reachableGoal(goal, probe.state);
    const plan = planWheel({ dx: Math.round(reach[0] - here[0]), dy: Math.round(reach[1] - here[1]) }, random);
    if (plan === null) return null;
    const visible = await pointing.visibleOf(page);
    if (visible === null) return null;
    const area = await areaOf(chain, visible, deadline);
    if (area === null) return null;
    const callMs = (now() - startedAt) / WHEEL_PREPARE_CALLS;
    const [shareX, shareY] = probe.state.fractions[Math.floor(random() * probe.state.fractions.length)];
    const spot = { x: area.x + shareX * area.width, y: area.y + shareY * area.height };
    const around = { x: spot.x - WHEEL_SPOT_BOX_PX / 2, y: spot.y - WHEEL_SPOT_BOX_PX / 2, width: WHEEL_SPOT_BOX_PX, height: WHEEL_SPOT_BOX_PX };
    return { here, plan, around, visible, callMs };
  }

  // Every tick fitted to a window with the approach set aside: the floor of a
  // motion, its planning and its late end, which is a frame plus the cost of
  // the move call that ends it, measured on this runner. Null when only some of
  // the ticks fit: a path is only worth its time with all of them. Without a
  // window, the natural plan.
  function fitWithApproach(plan, { roomMs, callMs }) {
    if (roomMs === null) return fitWheel(plan, null);
    const fitted = fitWheel(plan, roomMs - MOVE_FLOOR_MS - WHEEL_APPROACH_PLAN_MS - WHEEL_APPROACH_LATE_MS - callMs);
    return fitted !== null && fitted.ticks.length === plan.ticks.length ? fitted : null;
  }

  // The pointer goes to the spot, and the ticks are fitted to what is left. They
  // are fitted first with the floor of an approach, its planning and its late
  // end kept aside; the approach then gets what the fitted ticks leave, less its
  // late end, so a window that holds both never moves the pointer for nothing.
  // A window that holds the ticks but not that floor still wheels: the pointer
  // jumps to the spot with one move, kept aside at the cost of a call and the
  // frame the move waits. A window too short for every tick even then sends
  // the first ticks that fit after the jump, and the exact scrollTo does the
  // rest; only a window without room for the call of one tick moves nothing.
  // The approach may also jump when it finds its window short at its own clock
  // read, so no margin of a few milliseconds decides whether a tick is sent.
  // It is handed the visible area read before the fit, and the fit is done
  // again if it still ran over. Once the pointer is over the spot, what is left
  // only decides how tight and how many the ticks are, never whether they go:
  // a move that ended later than its share keeps the fit it had when not even
  // one tick fits any more, and sendTicks drops the ticks that would start past
  // the end of the window. Null when nothing fits.
  async function approach(page, { around, plan, ticksEnd, random, visible, callMs, signal }) {
    const roomMs = ticksEnd === null ? null : ticksEnd - now();
    const roomed = fitWithApproach(plan, { roomMs, callMs });
    const jumpMs = Math.max(callMs, WHEEL_CALL_COST_MS) + WHEEL_APPROACH_LATE_MS;
    const first = roomed ?? fitWheel(plan, roomMs - jumpMs);
    if (first === null) return null;
    const lateMs = WHEEL_APPROACH_LATE_MS + callMs;
    const approachDeadline = ticksEnd === null ? null : roomed === null ? now() : ticksEnd - wheelSpanMs(first) - lateMs;
    const landed = await pointing.glide(page, around, { random, deadline: approachDeadline, canOvershoot: false, slowdown: 1, visible, canJump: true, signal });
    if (landed === null) return null;
    return ticksEnd === null ? first : (fitWheel(first, ticksEnd - now()) ?? first);
  }

  // Every tick was sent, the settle ended short of where they take the element,
  // and the element can still move on there: a tick is still on its way, and a
  // page that removes the element once it gets there does so after the settle.
  // An element that is gone by now counts too when the last place it was seen
  // is that point: the tick landed between the settle and this question, and
  // the page removed the element in response.
  async function isLanding({ session, probe }, { expected, settledAt }) {
    if (expected === null || isSame(settledAt, expected)) return false;
    if (await guard(call({ session, world: probe.world }, canWheelTargetMoveOn, [probe.type, expected]))) return true;
    return isSame(await positionOf(session, probe), expected);
  }

  // The ticks end a settle reserve before the deadline, so the last of them has
  // time to land inside the window. A tick still on its way after the settle
  // may land until the bound a settle without a window has, from the same
  // moment; the finish waits for it until then.
  async function wheelOn(target, { goal, random, approachRandom, deadline, own, signal }) {
    const found = await prepare(target, { goal, random, deadline });
    if (found === null) return;
    const ticksEnd = deadline === null ? null : deadline - WHEEL_SETTLE_RESERVE_MS;
    const fitted = await approach(target.page, { ...found, ticksEnd, random: approachRandom, signal });
    if (fitted === null) return;
    if (ticksEnd !== null) await waitUntil(ticksEnd - wheelSpanMs(fitted));
    const expected = await sendTicks(target, { plan: fitted, deadline: ticksEnd, own, start: found.here, signal });
    const landingDue = now() + WHEEL_SETTLE_MAX_MS;
    own.settledAt = await settle(target.session, target.probe, { deadline, expected });
    if (!(await isLanding(target, { expected, settledAt: own.settledAt }))) return;
    own.landingAt = expected;
    own.landingDue = landingDue;
  }

  // The probe is released on every path once armed, also when the target has
  // no clear point for the wheel: it may already watch the element's scrolls.
  async function inSession({ page, chain }, session, options) {
    const probe = await armTarget(session, chain, options.lookupMs);
    if (probe === null) return;
    try {
      if (probe.state.fractions.length > 0) await wheelOn({ page, chain, session, probe }, options);
    } finally {
      await release(session, probe);
    }
  }

  // The part of a scroll that runs ahead of the step's marker. Every lookup of
  // the element is bounded by what is left before the deadline and raced against
  // the failure signal, so an element that is not there yet delays nothing; with
  // no room for a wheel at all, the plain scrollTo of the step is all there is.
  // The plan stops waiting for the lead at the step's offset; what is left runs
  // on, and its late findings are written to its own outcome record.
  async function lead(page, chain, { goal, random, approachRandom, deadline, signal }) {
    if (deadline !== null && deadline - now() < MOVE_FLOOR_MS + WHEEL_SETTLE_RESERVE_MS) return;
    const own = freshOutcome();
    outcome = own;
    const lookupMs = () => boundedMs(PROBE_TIMEOUT_MS, deadline, now);
    const run = (session) => inSession({ page, chain }, session, { goal, random, approachRandom, deadline, lookupMs, own, signal });
    try {
      await guard(scrolling.withSession({ page, chain, lookupMs }, run));
    } catch (error) {
      if (isFailed()) throw error;
    }
  }

  // Where the element is, read back with a short lookup: the exact scrollTo
  // found it a moment ago, so a lookup that waits means the page removed it,
  // and that leaves nothing to correct. Only the failure of the replay is an
  // error.
  function readBack(page, chain) {
    return guard(scrolling.positionOf(page, chain, readBackLookupMs)).catch((error) => {
      if (isFailed()) throw error;
      return null;
    });
  }

  // The exact scrollTo. When the settle saw the wheel bring the element to the
  // position, or saw it still in the page with a tick on its way there, it is
  // redundant, and an element the page removed in response to the scroll
  // counts as done: answers false then. An element that was not there yet, or
  // that the page removed short of the position, keeps the strict failure of
  // the plain scrollTo.
  async function applyExact(page, chain, { position, wasReached }) {
    if (!wasReached) {
      await guard(scrolling.scrollTo(page, chain, position));
      return true;
    }
    try {
      await guard(scrolling.scrollWithin(page, chain, { position, lookupMs: readBackLookupMs }));
      return true;
    } catch (error) {
      if (isFailed()) throw error;
      return false;
    }
  }

  // The ticks the lead left on their way land before the exact scrollTo: one
  // that lands after it moves the element on past the position, and on a
  // loaded runner it lands later than any pause of the read-back. Waits until
  // the element is where they take it, or until they are due. Answers whether
  // the element could be read: one that cannot was removed by the page.
  async function awaitLanding(page, chain, { landingAt, landingDue }) {
    let here = await readBack(page, chain);
    while (here !== null && !isSame(here, landingAt) && now() < landingDue) {
      await guard(sleep(Math.min(WHEEL_POLL_MS, landingDue - now())));
      here = await readBack(page, chain);
    }
    return here !== null;
  }

  // Whatever the wheel did, the element ends at exactly the recorded position:
  // the exact scrollTo once the ticks on their way landed, and after a wheel a
  // read-back, since a tick that landed after the scrollTo moves the element on
  // again; one more scrollTo undoes it, with the read-back's short bound: the
  // element was there a moment ago. An element the page removed while a tick
  // was taking it to the position counts as done, as in applyExact.
  async function finish(page, chain, position) {
    const { hasTicked: didTick, settledAt, landingAt, landingDue } = outcome;
    const wasReached = isSame(settledAt, position) || isSame(landingAt, position);
    outcome = freshOutcome();
    const isFound = landingAt === null || (await awaitLanding(page, chain, { landingAt, landingDue }));
    if (wasReached && !isFound) return;
    const isThere = await applyExact(page, chain, { position, wasReached });
    if (!didTick || !isThere) return;
    await guard(sleep(WHEEL_READBACK_MS));
    const landed = await readBack(page, chain);
    if (landed !== null && !isSame(landed, position)) await applyExact(page, chain, { position, wasReached: true });
  }

  return { lead, finish };
}
`;
