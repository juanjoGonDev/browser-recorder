// The part of the runtime that scrolls the way a hand on a mouse wheel does:
// the pointer goes to a point where the wheel reaches the element, ticks follow
// in bursts, and the scroll position is polled in the isolated world. Wheel
// has no completion signal and not every box takes it, so the closing step is
// always the exact isolated-world scrollTo. Wheel is best effort: any error
// but the failure of the replay only means there is no wheel. Plain JavaScript
// inside a string, like the rest of the prelude: no backticks and no
// dollar-brace. Needs the input budget, wheel plan and wheel probe preludes.
export const wheelPrelude = String.raw`function createWheeling({ scrolling, pointing, sleep, now, guard, isFailed }) {
  const call = (session, world, fn, args) => scrolling.callInWorld(session, world, fn, args);
  // Set by every tick sent, read and cleared by the finish that follows.
  let hasTicked = false;
  // Where the settle saw the element last; read and cleared by the same finish.
  let settledAt = null;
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
  async function sendTicks(page, session, probe, plan, deadline) {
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
      hasTicked = true;
      sent = [sent[0] + tick.dx, sent[1] + tick.dy];
      if (!tick.isBurstEnd) continue;
      const next = await positionOf(session, probe);
      stalls = isSame(next, seen) ? stalls + 1 : 0;
      if (stalls >= WHEEL_STALL_BURSTS) return null;
      seen = next;
    }
    return start === null ? null : [start[0] + sent[0], start[1] + sent[1]];
  }

  // The latest moment a settle may poll: its own bound, and in a recorded
  // window the deadline. Ticks that ran late get room for two reads, but never
  // more than the lead's end margin past the deadline, so a settle that starts
  // after the deadline cannot push the step's marker.
  function settleLimit(deadline) {
    const limit = now() + WHEEL_SETTLE_MAX_MS;
    if (deadline === null) return limit;
    const room = Math.min(now() + WHEEL_POLL_MS * 2, deadline + LEAD_END_MARGIN_MS);
    return Math.min(limit, Math.max(deadline, room));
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
    const limit = settleLimit(deadline);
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

  async function wheelOn(page, chain, session, probe, { goal, random, approachRandom, deadline }) {
    const here = await positionOf(session, probe);
    if (here === null) return;
    const plan = planWheel({ dx: Math.round(goal[0] - here[0]), dy: Math.round(goal[1] - here[1]) }, random);
    const area = plan === null ? null : await areaOf(page, chain, deadline);
    if (area === null) return;
    const [shareX, shareY] = probe.state.fractions[Math.floor(random() * probe.state.fractions.length)];
    const spot = { x: area.x + shareX * area.width, y: area.y + shareY * area.height };
    const around = { x: spot.x - 1, y: spot.y - 1, width: 2, height: 2 };
    // The ticks end a settle reserve before the deadline, so the last of them
    // has time to land inside the window.
    const ticksEnd = deadline === null ? null : deadline - WHEEL_SETTLE_RESERVE_MS;
    const approachDeadline = ticksEnd === null ? null : ticksEnd - wheelSpanMs(plan);
    const landed = await pointing.glide(page, around, { random: approachRandom, deadline: approachDeadline, canOvershoot: false, slowdown: 1 });
    const fitted = landed === null ? null : fitWheel(plan, ticksEnd === null ? null : ticksEnd - now());
    if (fitted === null) return;
    if (ticksEnd !== null) await waitUntil(ticksEnd - wheelSpanMs(fitted));
    const expected = await sendTicks(page, session, probe, fitted, ticksEnd);
    settledAt = await settle(session, probe, { deadline, expected });
  }

  async function inSession(page, chain, session, options) {
    const probe = await armTarget(session, chain, options.lookupMs);
    if (probe === null || probe.state.fractions.length === 0) return;
    try {
      await wheelOn(page, chain, session, probe, options);
    } finally {
      await release(session, probe);
    }
  }

  // The part of a scroll that runs ahead of the step's marker. Every lookup of
  // the element is bounded by what is left before the deadline and raced against
  // the failure signal, so an element that is not there yet delays nothing; with
  // no room for a wheel at all, the plain scrollTo of the step is all there is.
  async function lead(page, chain, goal, { random, approachRandom, deadline }) {
    if (deadline !== null && deadline - now() < MOVE_FLOOR_MS + WHEEL_SETTLE_RESERVE_MS) return;
    settledAt = null;
    const lookupMs = () => boundedMs(PROBE_TIMEOUT_MS, deadline, now);
    const run = (session) => inSession(page, chain, session, { goal, random, approachRandom, deadline, lookupMs });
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
  // after the scrollTo moves the element on again; one more scrollTo undoes it.
  async function finish(page, chain, position) {
    const didTick = hasTicked;
    const wasReached = isSame(settledAt, position);
    hasTicked = false;
    settledAt = null;
    const isThere = await applyExact(page, chain, position, wasReached);
    if (!didTick || !isThere) return;
    await guard(sleep(WHEEL_READBACK_MS));
    const landed = await readBack(page, chain);
    if (landed !== null && !isSame(landed, position)) await guard(scrolling.scrollTo(page, chain, position));
  }

  return { lead, finish };
}
`;
