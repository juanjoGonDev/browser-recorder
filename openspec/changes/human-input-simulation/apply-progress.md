# Apply progress: human-input-simulation

Mode: strict TDD, hybrid store, single PR #22, one commit per phase.

## Task 1.1 findings: the code as it is now

replay-run-log has landed. Real names match the design:

- `createRuntime(context, { close })` in `script-prelude.ts` (228 lines, so 72 lines of budget before the 300-line lint limit). It owns `failing = createFailure(...)`, `failing.guard(p)` (races `p` against the shared failure signal) and `failing.isFailed()`. `rt.at(offset, { isFollowUp, isPassive })` already races `pace` and `detection.idle()` through `guard`, and arms `settling` only when `!isFollowUp && !isPassive`.
- `createSleeper()` clears every pending timer on failure, so a cancelled `sleep` never resolves. Every new wait therefore has to go through `failing.guard` (or race `failure`) or it hangs.
- `createScrolling(context, { elementTimeoutMs })` in `scroll-prelude.ts` (150 lines) exposes only `scrollTo`. Its helpers `framesOf`, `sessionFor`, `call`, `worldsOf`, `scrollElement` are closures inside it; the in-world functions `armScrollProbe` and `readScrollProbe` are top-level and serialized with `toString()`.
- `createHovering({ timeoutMs, print, describeStep })` takes a locator only; `hover(locator)` calls `locator.hover({ timeout })`.
- `timing-prelude.ts` still carries `keyPause`, `KEY_DELAY_DIVISOR` and `fillField`; `rt.fill` is `fillField(locator, value, timing)`.
- `render-step.ts` already has `isFollowUp` and `isPassive`; `generate-script.ts` `renderWait` emits `{ isFollowUp: true }` or `{ isPassive: true }`.
- `tests/support/cdp-trace.ts` exports `traceSessions(context)`; it records only what our own sessions send. It cannot see Patchright's internal channel.
- Fixture server `/__report?state=...` and the synchronous-XHR reporting pattern of `typing.html` are reused by `input-log.html`.

No difference from the design that changes the later tasks.

## Pin findings (P1)

1. `Page.getLayoutMetrics` through a per-call `context.newCDPSession(page)`: works with `viewport: null`, follows an emulated viewport, and delivers no `Runtime`/`Console` events to a session. Our own trace is exactly `['Page.getLayoutMetrics']`. PASS.
2. `trial: true` click with `position`: sends no press or click event and delivers no `Runtime`/`Console` event to a watching session. PASS.
3. A smooth wheel followed by an isolated-world `scrollTo` ends exact at the target (also when the wheel never reached the panel). PASS. The settle poll stays as designed; it is a safety net, not a requirement.

Limits of the pins and one discovery:

- Patchright's own channel (used by `locator.click` and the trial) is not observable from a test. The classic `console.debug(error)` stack-getter probe is a no-op on this Chromium (153): it did not fire even after our session enabled `Runtime`, so it was dropped. The pin uses session-level event delivery with a positive control (`Page.enable` delivering `Page.frameNavigated`). The ESLint rule that forbids the literal `Runtime.enable` stays untouched.
- Discovery: Patchright's click `position` counts from the padding box, so a button with a 2px border lands 2px right and down of `box.origin + position`. The design's `position = T - box.origin` can therefore be off by the border width. The inner point sits at least `INNER_MARGIN_RATIO` (20%) inside the box and the pointer path already ended at T, so the result still lands inside the box. Later tasks assert "within the box" and not "exactly T" for the click point.
- `tests/support/load-input-preludes.ts` (task 1.2) is created in Phase 3 together with the first prelude it loads, so it never exists as dead code.

## P3 notes and deviations

- `isFollowUp` and `isPassive` moved from `render-step.ts` to a new `step-kinds.ts` so the pure `input-context.ts` can use them without an import cycle with the render modules (render-step will import render-input, which imports input-context). Behavior unchanged; `generate-script.ts` imports from the new file.
- Added `input-budget-prelude.ts` (not in the design's file list): the budget constants (`LEAD_END_MARGIN_MS`, `MOVE_FLOOR_MS`, `STEP_FLOOR_MS`, `BOX_TIMEOUT_MS`, `TRIAL_TIMEOUT_MS`, `PROBE_TIMEOUT_MS`, `CARRY_END_MARGIN_MS`) and the three shared helpers `fitFactor`, `clamp`, `lerp`, so the three pure preludes do not repeat them.
- `planPath` also returns `entry` (where the straight last stretch starts), so the "tail stays on the target" rule of decision 9 is testable. It draws exactly `PATH_DRAWS` (10) values: 2 inner point, 4 control points, 1 overshoot gate and ratio, 1 duration jitter, 2 random start. A box with no visible inner point returns null after drawing.
- Compression of a path keeps the move and thins steps once a step would be shorter than `STEP_FLOOR_MS`, so a 200 ms window gives 25 steps instead of an instant action. Below `MOVE_FLOOR_MS` it returns null (instant action).
- Typing draws 1 + 5 per code point regardless of characters; typing and wheel compression return null when the mean per-key (tick) time falls under `KEY_FLOOR_MS` (`WHEEL_TICK_FLOOR_MS`).
- Wheel ticks are one `WHEEL_NOTCH_PX` each with a remainder last, or `ceil(distance / WHEEL_MAX_TICKS)` when the scroll would exceed the cap. They are built from cumulative per-axis amounts so the sum is exact on both axes.
- `tests/support/load-input-preludes.ts` (the loader deferred from task 1.2) is created here.

## TDD Cycle Evidence

| Task | Test file | Layer | Safety Net | RED | GREEN | Triangulate | Refactor |
|------|-----------|-------|------------|-----|-------|-------------|----------|
| 0.1-0.4 | N/A: docs, readback by grep | Docs | N/A | N/A | N/A | N/A | N/A |
| 1.1 | N/A: reading | Docs | N/A | N/A | N/A | N/A | N/A |
| 1.2 | fixture `input-log.html`, used by 1.3 | Fixture | N/A (new) | Written | Used by 1.3 | N/A | Clean |
| 1.3 | `tests/integration/script-generation/input-protocol-pins.test.ts` | Integration | N/A (new) | First run failed on the console probe (instrument was a no-op on Chromium 153) and the click point (padding box); both fixed in the pin, not in code | 7/7 | 3 metrics cases + control, trial, real click | Clean |
| 2.1 | `tests/unit/script-generation/timing-prelude.test.ts` | Unit | 33/33 (timing + fill files) | Characterization captured pre-change | Passed | N/A (approval) | Clean |
| 2.2 | same file | Unit | 33/33 | Failed to load: `deriveSeed` not defined | 39/39 | seeds 0,7,8 x keys 0,1; ordinal, purpose, seed independence; no draw leakage | Clean |
| 1.4 | same file | Integration | N/A (new) | Pin written first | 2/2 | wheel reaches panel; wheel never reaches panel | Clean |
| 3.1 | `tests/unit/script-generation/input-context.test.ts` | Unit | 101/101 (generate-script, render-step) | Module not found | 14/14 | click, dblclick, Tab, Shift+Tab; other target, nth, frame, page, key, intervening action, walk-back, first-action-decides; nextOffset last/null | Moved step kinds into `step-kinds.ts` |
| 3.2 | `tests/unit/script-generation/pointer-path-prelude.test.ts` | Unit (pure) | N/A (new) | Module not found | 23/23 | 200 seeds per property; short/long, corner start, partly offscreen, offscreen null; fit: long/short/floor | Last-move rounding fixed, thin moves extracted |
| 3.3 | `tests/unit/script-generation/typing-rhythm-prelude.test.ts` | Unit (pure) | N/A (new) | Module not found | 14/14 | space vs punctuation vs letter over 300 seeds; bursts; skew; fixed draws on 4 value shapes; fit/floor/empty | Clean |
| 3.4 | `tests/unit/script-generation/wheel-plan-prelude.test.ts` | Unit (pure) | N/A (new) | Module not found | 21/21 | 10 distances x both signs, both axes, cap, zero, burst shape, fit/floor | Backtick in a comment broke the raw template; fixed |

## P2 notes and deviation

- Characterization first: seed-7 inter-step waits are `[257,290,885,705,589]`, and after a fill of 4 code points `[589,513,553]`, captured from the old code before the change. They are now asserted against `advanceLegacyKeyDraws(n)`, which draws `n` values from the main stream in human mode only. `perform()` of a fill calls it (not the plan factory), so the order of draws stays the same as before.
- New API: `deriveSeed(seed, key)` (fmix32 of `seed ^ imul(key+1, 0x9e3779b9)`, constants cross-checked with an independent Python implementation) and `timing.inputRandom(ordinal, purpose)` for `APPROACH`, `TYPING`, `WHEEL`, `CARRY`.
- Deviation: `keyPause`, `KEY_DELAY_DIVISOR` and `fillField` stay (marked transitional) until task 4.3, because `rt.fill` still uses them and removing them now would leave the commit without a typing path. Task 4.3 removes them.
- Goldens regenerated (the prelude text is part of every golden) with a scratch script that calls `generateScript` on the same recordings the test uses.

## Status

- P0, P1, P2, P3 done. Next: P4 (runtime preludes).
