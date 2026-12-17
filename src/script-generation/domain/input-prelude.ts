// The part of the runtime that gives every input step two phases. The lead is
// best effort and runs ahead of the step's marker in recorded mode (inside the
// time the person had) or at the start of the step in human mode: the pointer
// approach, the wheel or the typing. The perform is the strict Patchright call
// the step always had, so strictness, retries and error attribution are
// unchanged. The navigation wait is armed once, right before the first event
// that acts, and never by a passive plan. Plain JavaScript inside a string,
// like the rest of the prelude: no backticks and no dollar-brace. Needs the
// input budget, typing rhythm, pointer, typing and wheel preludes.
export const inputPrelude = String.raw`function createInput(settings) {
  const { pointing, typing, wheeling, timing, hovering, settling, failing, deadlineFor, timeout, now } = settings;
  const guard = failing.guard;
  let nextOrdinal = 0;

  // Waits for a lead, but in a recorded window not past its offset: a page with
  // long tasks makes every call of a lead wait, and none of them may hold the
  // marker. What is left runs on, and perform waits for it.
  async function waitForLead(work, deadline) {
    if (deadline === null) return work;
    await Promise.race([work, timeout(Math.max(deadline + LEAD_END_MARGIN_MS - now(), 0))]);
  }

  // The lead rethrows only the failure of the replay, and nothing may act once
  // the replay failed: a failure that the rest of a cut lead met ends the step
  // here, before it arms or sends anything. The rest is waited for only so long:
  // a call stuck on a busy page would otherwise hold every later marker, and
  // every call the step makes afterwards is guarded against the failure anyway.
  async function rethrowLeftover(leftover) {
    const failure = await Promise.race([leftover, timeout(LEAD_LEFTOVER_MAX_MS).then(() => null)]);
    if (failure !== null) throw failure;
  }

  // Whatever the lead still has to send is abandoned once the step acts, or
  // fails: the pointer and the keyboard are shared with the next step.
  async function untilStopped(signal, wait) {
    try {
      await wait();
    } finally {
      signal.isStopped = true;
    }
  }

  function helpersOf(ordinal, state) {
    return {
      signal: { isStopped: false },
      random: (purpose) => timing.inputRandom(ordinal, purpose),
      armOnce() {
        if (!state.shouldArm || state.isArmed) return;
        state.isArmed = true;
        settling.arm(state.page);
      },
    };
  }

  // Plans are numbered in the order they are made, and every plan draws from
  // streams of its own, so a plan that is skipped never shifts another.
  function makePlan(steps) {
    const ordinal = nextOrdinal;
    nextOrdinal += 1;
    const state = { shouldArm: false, isArmed: false, isLed: false, page: null };
    const helpers = helpersOf(ordinal, state);
    const { signal } = helpers;
    // What the lead still does after the step stopped waiting for it: it ends
    // with the failure it met, or with null.
    let leftover = Promise.resolve(null);
    async function lead(deadline) {
      if (state.isLed) return;
      state.isLed = true;
      const work = guard(steps.lead(helpers, deadline)).catch((error) => {
        if (failing.isFailed()) throw error;
      });
      leftover = work.then(() => null, (error) => error);
      await waitForLead(work, deadline);
    }
    return {
      setArming(shouldArm, page = null) {
        state.shouldArm = shouldArm;
        state.page = page;
      },
      lead,
      async perform() {
        // Human pacing has no offsets to fit: the motion is part of the step.
        await untilStopped(signal, async () => {
          if (timing.isHuman) await lead(null);
          await rethrowLeftover(leftover);
        });
        await steps.perform(helpers);
      },
    };
  }

  // A click, double click, check, hover or select: approach, then act at the
  // position the approach proved, or as the action always did without one.
  function pointerPlan(locator, { trial, act, isPointerMoved = true }) {
    let position = null;
    return makePlan({
      async lead(helpers, deadline) {
        const random = helpers.random('APPROACH');
        position = (await pointing.lead(locator, { random, deadline, canOvershoot: true, trial, isPointerMoved, signal: helpers.signal })).position;
      },
      async perform(helpers) {
        helpers.armOnce();
        await guard(act(position));
      },
    });
  }

  const atPosition = (position) => (position === null ? {} : { position });

  // The button goes down on the source and comes up on the drop, whatever
  // happens in between. Both ends keep the strict actionability of the hover.
  async function carryDrag(helpers, { source, target }, { position, deadline }) {
    const page = source.page();
    await guard(source.hover({ position }));
    helpers.armOnce();
    await guard(page.mouse.down());
    try {
      const drop = await pointing.carry(target, { random: helpers.random('CARRY'), deadline });
      await guard(drop === null ? target.hover() : target.hover({ position: drop }));
    } finally {
      await page.mouse.up().catch(() => {});
    }
  }

  function drag(source, target, { nextOffsetMs = null } = {}) {
    let position = null;
    return makePlan({
      async lead(helpers, deadline) {
        const trial = (options) => source.hover({ ...options, trial: true });
        const random = helpers.random('APPROACH');
        position = (await pointing.lead(source, { random, deadline, canOvershoot: true, trial, signal: helpers.signal })).position;
      },
      async perform(helpers) {
        // The carry, or the bookkeeping after a plain drag, ends before the next
        // step, which the offsets bound.
        const isBounded = !timing.isHuman && nextOffsetMs !== null;
        const deadline = isBounded ? deadlineFor(nextOffsetMs) - CARRY_END_MARGIN_MS : null;
        if (position === null) {
          helpers.armOnce();
          await guard(source.dragTo(target));
          await pointing.rest(target, deadline);
          return;
        }
        await carryDrag(helpers, { source, target }, { position, deadline });
      },
    });
  }

  function fill(locator, value, { isFocused = false, nativeValue = null } = {}) {
    let native = null;
    const nativeOf = () => (native ??= nativeValue === null ? Promise.resolve(null) : Promise.resolve().then(nativeValue));
    const settledNative = () => nativeOf().then((text) => ({ text, isBroken: false }), () => ({ text: null, isBroken: true }));
    return makePlan({
      async lead(helpers, deadline) {
        const { text, isBroken } = await settledNative();
        if (text !== null || isBroken) return;
        const rhythm = planTyping(value, helpers.random('TYPING'));
        return typing.lead(locator, { rhythm, deadline, isFocused, random: helpers.random('APPROACH'), arm: helpers.armOnce, signal: helpers.signal });
      },
      async perform(helpers) {
        const nativeText = await nativeOf();
        if (nativeText !== null) {
          helpers.armOnce();
          await guard(locator.fill(nativeText));
          return;
        }
        // A human fill used to draw one pause per code point from the stream of
        // the inter-step delays, and still does, so those delays do not move.
        if (timing.isHuman) timing.advanceLegacyKeyDraws(Array.from(value).length);
        helpers.armOnce();
        await typing.finish(locator, value);
      },
    });
  }

  function scroll(page, chain, position) {
    return makePlan({
      lead: (helpers, deadline) =>
        wheeling.lead(page, chain, { goal: position, random: helpers.random('WHEEL'), approachRandom: helpers.random('APPROACH'), deadline, signal: helpers.signal }),
      async perform(helpers) {
        helpers.armOnce();
        await wheeling.finish(page, chain, position);
      },
    });
  }

  return {
    click: (locator, options = {}) =>
      pointerPlan(locator, {
        trial: (trial) => locator.click({ ...options, ...trial, trial: true }),
        act: (position) => locator.click({ ...options, ...atPosition(position) }),
      }),
    dblclick: (locator, options = {}) =>
      pointerPlan(locator, {
        trial: (trial) => locator.dblclick({ ...options, ...trial, trial: true }),
        act: (position) => locator.dblclick({ ...options, ...atPosition(position) }),
      }),
    check: (locator, isChecked) =>
      pointerPlan(locator, {
        trial: (trial) => locator.setChecked(isChecked, { ...trial, trial: true }),
        act: (position) => locator.setChecked(isChecked, atPosition(position)),
      }),
    hover: (locator) =>
      pointerPlan(locator, {
        trial: (trial) => locator.hover({ ...trial, trial: true }),
        act: (position) => hovering.hover(locator, position),
      }),
    // A native popup cannot be driven: the approach only, no click and no trial.
    select: (locator, values) => pointerPlan(locator, { trial: null, isPointerMoved: false, act: () => locator.selectOption(values) }),
    fill,
    scroll,
    drag,
  };
}

// The input runtime with its parts wired: the pointer, the typing and the wheel
// share the replay's failure signal and clock.
function composeInput({ context, scrolling, timing, hovering, settling, failing, sleep, deadlineFor }) {
  const parts = { sleep, now: () => performance.now(), guard: failing.guard, isFailed: failing.isFailed };
  const pointing = createPointing({ context, ...parts });
  const typing = createTyping({ pointing, ...parts });
  const wheeling = createWheeling({ scrolling, pointing, ...parts });
  return createInput({ pointing, typing, wheeling, timing, hovering, settling, failing, deadlineFor, timeout: sleep, now: parts.now });
}
`;
