// The part of the runtime that types a recorded fill the way a person does:
// a click into the field when it does not have focus yet, then one key at a
// time on a human rhythm, and at the end the exact value. Typing is best
// effort: the first key that fails stops it, and the closing check fills the
// field with the strict call the replay always had. No value is ever printed
// or put in an error. Plain JavaScript inside a string, like the rest of the
// prelude: no backticks and no dollar-brace. Needs the input budget and
// typing rhythm preludes.
export const typingPrelude = String.raw`function createTyping({ pointing, sleep, now, guard, isFailed }) {
  async function waitUntil(due) {
    const wait = due - now();
    if (wait > 0) await guard(sleep(wait));
  }

  // The click that gives the field focus, with the approach of any click. The
  // plain call stands in when the approach has no time or no position. Only
  // the click acts, so the navigation wait is armed right before it.
  async function clickIn(locator, { random, approachDeadline, deadline, arm }) {
    const trial = (options) => locator.click({ ...options, trial: true });
    const { position } = await pointing.lead(locator, { random, deadline: approachDeadline, canOvershoot: true, trial });
    const options = { timeout: boundedMs(BOX_TIMEOUT_MS, deadline, now) };
    arm();
    await guard(locator.click(position === null ? options : { ...options, position }));
  }

  // Typing into a field that holds something would append: clear it, but only
  // then, because an empty field needs no extra input event.
  // Each call is bounded by what is left of the window when it starts: a field
  // that is not there makes the read wait for all of it, and the fill that
  // follows then has no time to spend.
  async function clearField(locator, deadline) {
    const readTimeout = boundedMs(KEY_TIMEOUT_MS, deadline, now);
    const text = await guard(locator.inputValue({ timeout: readTimeout }).catch(() => null));
    if (text === '') return;
    await guard(locator.fill('', { timeout: boundedMs(KEY_TIMEOUT_MS, deadline, now) }));
  }

  // A line break is Shift+Enter, which breaks the line in a textarea and in a
  // contenteditable and sends nothing in a chat box that sends on Enter; typing
  // the character itself would press a plain Enter.
  function pressKey(locator, item, timeout) {
    if (item.key === LINE_BREAK_KEY) return locator.press(LINE_BREAK_CHORD, { delay: item.holdMs, timeout });
    return locator.pressSequentially(item.key, { delay: item.holdMs, timeout });
  }

  // Each key is due at its planned time, so a slow call does not stretch the
  // rhythm. Late past the deadline, the rest is left to the closing fill.
  async function typeKeys(locator, plan, deadline) {
    let due = now();
    for (const item of plan.keys) {
      due += item.gapMs;
      await waitUntil(due);
      if (deadline !== null && now() >= deadline) return;
      const timeout = boundedMs(KEY_TIMEOUT_MS, deadline, now);
      await guard(pressKey(locator, item, timeout));
      due += item.holdMs + KEY_OVERHEAD_MS;
    }
  }

  // The part of a fill that runs ahead of the step's marker. With a deadline
  // the typing ends at it: the approach ends where the rhythm has to start,
  // and the rhythm is compressed when even that does not leave enough time.
  async function lead(locator, { rhythm, deadline, isFocused, random, arm }) {
    if (rhythm.keys.length === 0) return;
    try {
      if (deadline !== null && fitTyping(rhythm, deadline - now()) === null) return;
      if (!isFocused) await clickIn(locator, { random, approachDeadline: deadline === null ? null : deadline - rhythm.totalMs, deadline, arm });
      const remaining = deadline === null ? null : deadline - now();
      const fitted = fitTyping(rhythm, remaining);
      if (fitted === null) return;
      if (deadline !== null) await waitUntil(deadline - fitted.totalMs);
      if (isFocused) arm();
      await clearField(locator, deadline);
      await typeKeys(locator, fitted, deadline);
    } catch (error) {
      if (isFailed()) throw error;
    }
  }

  // The field ends with the exact value: masked, date and contenteditable
  // fields may not take typed text as is. The read is bounded, so a missing field
  // fails once, at the fill. The fill is the only strict point. Its
  // error is Patchright's own, and its call log quotes the value: the failure
  // prelude prints the first line of the message only.
  async function finish(locator, value) {
    const typed = await guard(locator.inputValue({ timeout: KEY_TIMEOUT_MS }).catch(() => null));
    if (typed !== value) await guard(locator.fill(value));
  }

  return { lead, finish };
}
`;
