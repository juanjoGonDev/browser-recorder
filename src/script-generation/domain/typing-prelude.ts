// The part of the runtime that types a recorded fill the way a person does:
// a click into the field when it does not have focus yet, then one key at a
// time on a human rhythm, and at the end the exact value. Typing is best
// effort: the first key that fails stops it, and the closing check fills the
// field with the strict call the replay always had. No value is ever printed
// or put in an error. Plain JavaScript inside a string, like the rest of the
// prelude: no backticks and no dollar-brace. Needs the input budget and
// typing rhythm preludes.
export const typingPrelude = String.raw`// Fields that hold more than one line: textarea and any contenteditable host.
const MULTI_LINE_SELECTOR = 'textarea, [contenteditable]:not([contenteditable="false"])';

function createTyping({ pointing, sleep, now, guard, isFailed }) {
  const waitUntil = (due) => waitUntilTime(due, { sleep, now, guard });
  // What the last lead did, for the finish of the same step: steps run one
  // after the other, and a finish forgets it, so no other step sees it.
  const freshOutcome = () => ({ hasTypedAll: false });
  let outcome = freshOutcome();

  // The click that gives the field focus, with the approach of any click. The
  // plain call stands in when the approach has no time or no position. Only
  // the click acts, so the navigation wait is armed right before it.
  async function clickIn(locator, { random, approachDeadline, deadline, arm, signal }) {
    const trial = (options) => locator.click({ ...options, trial: true });
    const { position } = await pointing.lead(locator, { random, deadline: approachDeadline, canOvershoot: true, trial, signal });
    const options = { timeout: boundedMs(BOX_TIMEOUT_MS, deadline, now) };
    ensureLeadRuns(signal);
    arm();
    await guard(locator.click(position === null ? options : { ...options, position }));
  }

  // Typing into a field that holds something would append: clear it, but only
  // then, because an empty field needs no extra input event.
  // Each call is bounded by what is left of the window when it starts: a field
  // that is not there makes the read wait for all of it, and the fill that
  // follows then has no time to spend.
  async function clearField(locator, deadline, signal) {
    const readTimeout = boundedMs(KEY_TIMEOUT_MS, deadline, now);
    const text = await guard(locator.inputValue({ timeout: readTimeout }).catch(() => null));
    if (text === '') return;
    ensureLeadRuns(signal);
    await guard(locator.fill('', { timeout: boundedMs(KEY_TIMEOUT_MS, deadline, now) }));
  }

  // A line break is Shift+Enter, which breaks the line in a textarea and in a
  // contenteditable and sends nothing in a chat box that sends on Enter; typing
  // the character itself would press a plain Enter.
  function pressKey(locator, item, timeout) {
    if (item.key === LINE_BREAK_KEY) return locator.press(LINE_BREAK_CHORD, { delay: item.holdMs, timeout });
    return locator.pressSequentially(item.key, { delay: item.holdMs, timeout });
  }

  // Only a field with lines takes that chord: in a single-line input of a form
  // it submits the form. A field that cannot be asked counts as single-line.
  async function hasLines(locator) {
    try {
      const lines = locator.page().locator(MULTI_LINE_SELECTOR);
      return (await guard(locator.and(lines).count())) > 0;
    } catch (error) {
      rethrowIfFailed(error, isFailed);
      return false;
    }
  }

  // The key that completes a code may close the page that holds the field, or
  // make it leave by navigating: its call then fails, although the key went in.
  // That is the last key only; a page that closed or left on an earlier key
  // leaves the value short. A count that fails on a page that is still open
  // says nothing.
  async function hasLeftAfterKey(locator) {
    if (locator.page().isClosed()) return true;
    try {
      return (await guard(locator.count())) === 0;
    } catch (error) {
      rethrowIfFailed(error, isFailed);
      return locator.page().isClosed();
    }
  }

  // The window decides which keys start, never when one ends: Patchright waits
  // out the hold inside the key call and skips the key up when the call times
  // out there, so a call cut short by the window leaves its key down for good,
  // and no floor covers the round trips of a loaded host. A key that starts
  // keeps the key timeout, as it does without a window.
  async function pressOne(locator, item, isLast) {
    try {
      await guard(pressKey(locator, item, KEY_TIMEOUT_MS));
    } catch (error) {
      if (isLast && !isFailed() && (await hasLeftAfterKey(locator))) return;
      throw error;
    }
  }

  // Each key is due at its planned time, so a slow call does not stretch the
  // rhythm. Late past the deadline, or at a line break the field cannot take,
  // the rest is left to the closing fill. Answers whether every key went in.
  async function typeKeys(locator, plan, { deadline, signal }) {
    let due = now();
    let canBreakLines = null;
    for (const item of plan.keys) {
      due += item.gapMs;
      await waitUntil(due);
      if (deadline !== null && now() >= deadline) return false;
      if (item.key === LINE_BREAK_KEY) {
        canBreakLines ??= await hasLines(locator);
        if (!canBreakLines) return false;
      }
      const isLast = item === plan.keys.at(-1);
      ensureLeadRuns(signal);
      await pressOne(locator, item, isLast);
      due += item.holdMs + KEY_OVERHEAD_MS;
    }
    return true;
  }

  // The click-in, when the field has no focus yet, and the rhythm that fits
  // what is left of the window; null when nothing fits.
  async function approach(locator, { rhythm, deadline, isFocused, random, arm, signal }) {
    if (deadline !== null && fitTyping(rhythm, deadline - now()) === null) return null;
    if (!isFocused) {
      const approachDeadline = deadline === null ? null : deadline - rhythm.totalMs;
      await clickIn(locator, { random, approachDeadline, deadline, arm, signal });
    }
    return fitTyping(rhythm, deadline === null ? null : deadline - now());
  }

  // The part of a fill that runs ahead of the step's marker. With a deadline
  // the typing ends at it: the approach ends where the rhythm has to start,
  // and the rhythm is compressed when even that does not leave enough time. A
  // focused field arms its wait right before the clear that precedes the first
  // key: the clear is the first event that acts on it.
  async function lead(locator, options) {
    const { rhythm, deadline, isFocused, arm, signal } = options;
    const own = freshOutcome();
    outcome = own;
    if (rhythm.keys.length === 0) return;
    try {
      const fitted = await approach(locator, options);
      if (fitted === null) return;
      if (deadline !== null) await waitUntil(deadline - fitted.totalMs);
      if (isFocused) arm();
      await clearField(locator, deadline, signal);
      own.hasTypedAll = await typeKeys(locator, fitted, { deadline, signal });
    } catch (error) {
      rethrowIfFailed(error, isFailed);
    }
  }

  // A field that every key reached and that the page then removed, or left by
  // navigating, holds the whole value as far as the person could tell: a code
  // field that submits itself does that. A page or popup that closed itself on
  // the last key is the same. A plain fill, which sets the value at once,
  // passes there too. The locator matches nothing then, or its page is closed;
  // a count that fails on a page that is still open says nothing.
  async function isGoneAfterTyping(locator, hasTypedAll) {
    if (!hasTypedAll) return false;
    try {
      return (await guard(locator.count())) === 0;
    } catch (error) {
      rethrowIfFailed(error, isFailed);
      return locator.page().isClosed();
    }
  }

  // The field ends with the exact value: masked, date and contenteditable
  // fields may not take typed text as is. The read is bounded, so a missing field
  // fails once, at the fill. The fill is the only strict point. Its
  // error is Patchright's own, and its call log quotes the value: the failure
  // prelude prints the first line of the message only. The field is asked for
  // again after the read, because a navigation may land between the two.
  async function finish(locator, value) {
    const { hasTypedAll } = outcome;
    outcome = freshOutcome();
    if (await isGoneAfterTyping(locator, hasTypedAll)) return;
    const typed = await guard(locator.inputValue({ timeout: KEY_TIMEOUT_MS }).catch(() => null));
    if (typed === value || (await isGoneAfterTyping(locator, hasTypedAll))) return;
    await guard(locator.fill(value));
  }

  return { lead, finish };
}
`;
