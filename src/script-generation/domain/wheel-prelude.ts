// The part of the runtime that scrolls the way a hand on a mouse wheel does:
// the pointer goes to a point where the wheel reaches the element, ticks follow
// in bursts, and the scroll position is polled in the isolated world. Wheel
// has no completion signal and not every box takes it, so the closing step is
// always the exact isolated-world scrollTo. Wheel is best effort: any error
// but the failure of the replay only means there is no wheel. Plain JavaScript
// inside a string, like the rest of the prelude: no backticks and no
// dollar-brace. Needs the input budget, wheel plan and wheel probe preludes.
export const wheelPrelude = String.raw`function createWheeling({ scrolling, pointing, sleep, timeout, now, guard, isFailed }) {
  const call = (session, world, fn, args) => scrolling.callInWorld(session, world, fn, args);
  // What the lead of the scroll in progress found: whether a tick was sent and
  // where the settle saw the element last. A lead that was cut short keeps
  // writing into its own record, so its late findings reach no other scroll.
  const freshOutcome = () => ({ hasTicked: false, settledAt: null });
  let outcome = freshOutcome();
  const readBackLookupMs = () => WHEEL_READBACK_LOOKUP_MS;
  const isSame = (first, second) => first !== null && second !== null && first[0] === second[0] && first[1] === second[1];

  async function waitUntil(due) {
    const wait = due - now();
    if (wait > 0) await guard(sleep(wait));
  }

  // Arms the wheel probe and reads where the wheel reaches the target: the
  // page's own scroller when the chain is empty, otherwise the last element.
  async function armTarget(session, chain, lookupMs) {
    const settings = { isPage: chain.length === 0, candidates: WHEEL_POINT_CANDIDATES, hasX: true, hasY: true };
    if (chain.length === 0) {
      const [world] = await scrolling.worldsOf(session);
      const type = 'br-wheel-' + globalThis.crypto.randomUUID();
      await call(session, world, armWheelProbe, [type, settings]);
      return { type, worlds: [world], world, state: await call(session, world, readWheelProbe, [type]) };
    }
    const { type, worlds, states } = await scrolling.probeElement(session, chain, { arm: armWheelProbe, read: readWheelProbe, args: [settings], lookupMs });
    const index = states.findIndex((state) => state.isFound);
    return index < 0 ? null : { type, worlds, world: worlds[index], state: states[index] };
  }

  async function release(session, probe) {
    for (const world of probe.worlds) await call(session, world, releaseWheelProbe, [probe.type]).catch(() => {});
  }

  const positionOf = (session, probe) => guard(call(session, probe.world, readWheelPosition, [probe.type]));

  // The box the probe's fractions are measured against, in main-frame
  // coordinates: the visible area for the page, the element's box otherwise.
  async function areaOf(page, chain, deadline) {
    if (chain.length > 0) return pointing.measure(chain[chain.length - 1], deadline);
    const visible = await pointing.visibleOf(page);
    return visible === null ? null : { x: 0, y: 0, width: visible.width, height: visible.height };
  }

  // Ticks are due at their planned time. After each burst the position is read:
  // bursts that move nothing mean this box does not take the wheel. Answers
  // where the element ends once every tick has landed, or null when that is
  // not known (no position, or a box that does not take the wheel).
  async function sendTicks(page, session, probe, { plan, deadline, own }) {
    let due = now();
    const start = await positionOf(session, probe);
    let seen = start;
    let sent = [0, 0];
    let stalls = 0;
    for (const tick of plan.ticks) {
      due += tick.gapMs;
      await waitUntil(due);
      // The last tick is due at the deadline itself, so only later is late.
      if (deadline !== null && now() > deadline) break;
      await guard(page.mouse.wheel(tick.dx, tick.dy));
      own.hasTicked = true;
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
  // its end would chain into the scroller behind it. The exact scrollTo that
  // closes the step clamps by itself and does the rest.
  function reachableGoal(goal, max) {
    if (!max) return goal;
    return [clamp(goal[0], 0, max[0]), clamp(goal[1], 0, max[1])];
  }

  async function wheelOn(page, chain, session, probe, { goal, random, approachRandom, deadline, own }) {
    const here = await positionOf(session, probe);
    if (here === null) return;
    const reach = reachableGoal(goal, probe.state.max);
    const plan = planWheel({ dx: Math.round(reach[0] - here[0]), dy: Math.round(reach[1] - here[1]) }, random);
    const area = plan === null ? null : await areaOf(page, chain, deadline);
    if (area === null) return;
    const [shareX, shareY] = probe.state.fractions[Math.floor(random() * probe.state.fractions.length)];
    const spot = { x: area.x + shareX * area.width, y: area.y + shareY * area.height };
    const around = { x: spot.x - 1, y: spot.y - 1, width: 2, height: 2 };
    // The ticks end a settle reserve before the deadline, so the last of them
    // has time to land inside the window. They are fitted first, with the
    // floor of an approach kept aside; the approach then gets what the fitted
    // ticks leave, and the fit is done again if it ran over.
    const ticksEnd = deadline === null ? null : deadline - WHEEL_SETTLE_RESERVE_MS;
    const roomMs = ticksEnd === null ? null : ticksEnd - now();
    const first = fitWheel(plan, roomMs === null ? null : roomMs - MOVE_FLOOR_MS);
    if (first === null) return;
    const approachDeadline = ticksEnd === null ? null : ticksEnd - wheelSpanMs(first);
    const landed = await pointing.glide(page, around, { random: approachRandom, deadline: approachDeadline, canOvershoot: false, slowdown: 1 });
    const fitted = landed === null ? null : fitWheel(first, ticksEnd === null ? null : ticksEnd - now());
    if (fitted === null) return;
    if (ticksEnd !== null) await waitUntil(ticksEnd - wheelSpanMs(fitted));
    const expected = await sendTicks(page, session, probe, { plan: fitted, deadline: ticksEnd, own });
    own.settledAt = await settle(session, probe, { deadline, expected });
  }

  // The probe is released on every path once armed, also when the target has
  // no clear point for the wheel: it may already watch the element's scrolls.
  async function inSession(page, chain, session, options) {
    const probe = await armTarget(session, chain, options.lookupMs);
    if (probe === null) return;
    try {
      if (probe.state.fractions.length > 0) await wheelOn(page, chain, session, probe, options);
    } finally {
      await release(session, probe);
    }
  }

  // Waits for work but not past the limit. What is left of it runs on, and its
  // failure is nobody's any more.
  function within(work, limit) {
    work.catch(() => {});
    if (limit === null) return work;
    return Promise.race([work, timeout(Math.max(limit - now(), 0))]);
  }

  // The part of a scroll that runs ahead of the step's marker. Every lookup of
  // the element is bounded by what is left before the deadline and raced against
  // the failure signal, so an element that is not there yet delays nothing; with
  // no room for a wheel at all, the plain scrollTo of the step is all there is.
  // In a recorded window the whole lead, the release of the probe and the detach
  // of the session included, ends by the deadline plus the end margin, which is
  // the step's own offset: a page with long tasks makes each call wait.
  async function lead(page, chain, goal, { random, approachRandom, deadline }) {
    if (deadline !== null && deadline - now() < MOVE_FLOOR_MS + WHEEL_SETTLE_RESERVE_MS) return;
    const own = freshOutcome();
    outcome = own;
    const lookupMs = () => boundedMs(PROBE_TIMEOUT_MS, deadline, now);
    const run = (session) => inSession(page, chain, session, { goal, random, approachRandom, deadline, lookupMs, own });
    const limit = deadline === null ? null : deadline + LEAD_END_MARGIN_MS;
    try {
      await guard(within(scrolling.withSession({ page, chain, lookupMs }, run), limit));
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
  // position, it is redundant, and an element the page removed in response to
  // the scroll counts as done: answers false then. An element that was not
  // there yet keeps the strict failure of the plain scrollTo.
  async function applyExact(page, chain, position, wasReached) {
    if (!wasReached) {
      await guard(scrolling.scrollTo(page, chain, position));
      return true;
    }
    try {
      await guard(scrolling.scrollWithin(page, chain, position, readBackLookupMs));
      return true;
    } catch (error) {
      if (isFailed()) throw error;
      return false;
    }
  }

  // Whatever the wheel did, the element ends at exactly the recorded position:
  // the exact scrollTo, and after a wheel a read-back, since a tick that landed
  // after the scrollTo moves the element on again; one more scrollTo undoes it,
  // with the read-back's short bound: the element was there a moment ago.
  async function finish(page, chain, position) {
    const { hasTicked: didTick, settledAt } = outcome;
    const wasReached = isSame(settledAt, position);
    outcome = freshOutcome();
    const isThere = await applyExact(page, chain, position, wasReached);
    if (!didTick || !isThere) return;
    await guard(sleep(WHEEL_READBACK_MS));
    const landed = await readBack(page, chain);
    if (landed !== null && !isSame(landed, position)) await applyExact(page, chain, position, true);
  }

  return { lead, finish };
}
`;
