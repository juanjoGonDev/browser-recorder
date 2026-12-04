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

## P4 notes and deviations

- Runtime layering: `createInput` receives `pointing`, `typing` and `wheeling` as settings, so its unit tests exercise the orchestration (arming, modes, drag, streams) with fakes. `script-prelude.ts` composes the three real ones in task 5.2. Because of that, the wiring half of task 4.3 (replace `rt.fill`, remove `fillField`, `keyPause` and `KEY_DELAY_DIVISOR`, update `script-prelude-fill.test.ts`) moves to 5.2: until the generated code calls the new plans, the old fill path must keep working.
- Arming of a fill: `typing.lead` arms after the approach and right before the click-in click (the trial and the moves do not act), or right before the first key when the field is already focused. A compressed or skipped typing arms in `perform`, before the closing fill. Click, dblclick, check and select arm in `perform` after the approach; drag arms before `mouse.down`; hover and scroll never arm.
- Drag strictness (the design left it open): with a source position the strict calls are `source.hover({ position })`, `mouse.down`, the carry, `target.hover({ position })` and `mouse.up` in `finally`; both hovers keep Patchright's actionability checks, and a failing drop hover fails the step. Without a source position the original `dragTo` runs.
- Wheel probe: clear points are computed with both axes enabled (the distance is only known after reading the target's position), so a point is clear when the nearest scroller on either axis is the target. The probe functions were tested in a real isolated world (`wheel-probe.test.ts`) instead of with fakes, using a new fixture `input-log-wheel.html` (planned for 6.1, created here). State field renamed `isFound` (lint rule for boolean names).
- Wheel stall rule: `WHEEL_STALL_BURSTS = 2` bursts that move nothing stop the wheel (one burst may read before the first animation frame). The last tick is due at the deadline itself, so only a later time is late (found by the compression test).
- Wheel plans choose the clear point with one draw of the `WHEEL` stream after the plan's draws; the path to it uses the `APPROACH` stream of the same plan ordinal.
- `pointing` also exposes `measure` and `visibleOf`; `carry` re-measures the drop box and answers null when the point left it.
- Compression keeps the pointer moves thinned, never longer than the window; every wait goes through `guard` and every lead step re-checks the deadline.
- `centreOf`, `isWithin` and `visibleOf` were written together with their tests (trivial helpers); the tests still fail if the helpers are wrong.
- Goldens regenerated again (scroll and hover preludes changed).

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
| 4.1 | `scroll-prelude.test.ts` (3 new), `wheel-probe.test.ts` (new, real Chromium) | Unit + Integration | 11/11 (scroll unit + runtime) | 3 failed: `probeElement` / `withSession` missing; probe module not found | 14/14 and 11/11 | two worlds, dispatch failure, detach on error; list, shadow root, wheel-less box, covered, other axis, candidate cap, page, covered page, position read/release | Generic `probeElement` shared by `scrollTo` |
| 4.2 | `pointer-prelude.test.ts` | Unit (fakes, virtual time) | N/A (new) | Module not found | 22/22 | success, fit/short deadline, floor, metrics fail, no box, move throws, moved box, failed trial, vanished box, select without trial, state carry-over, shared page state, new page, failure rethrow, healthy swallow, carry, visibleOf | Clean |
| 4.3 | `typing-prelude.test.ts` | Unit (fakes, virtual time) | N/A (new) | Module not found | 20/20 | focus skip, clear rules, first throw, click throw, empty value, deadline fit, compress, floor, late stop, finish fallbacks | Arm moved after the approach (test updated first) |
| 4.4 | `wheel-prelude.test.ts` | Unit (fakes, virtual time) | N/A (new) | Module not found | 18/18 | element, page, no clear point, no glide, no box, at target, stall, probe error, lookup error, deadline, compression, settle bound, failure, finish | Deadline off-by-one fixed |
| 4.5 | `input-prelude.test.ts` | Unit (fakes) | N/A (new) | Module not found | 27/27 | click/dblclick/check/hover/select/fill/scroll/drag, arming once and never when passive, human vs recorded, streams by ordinal, drag release in finally, dragTo fallback, failure | Loader lacked the typing rhythm (swallowed ReferenceError) |
| 4.6 | `hover-prelude.test.ts` (2 new) | Unit | 7/7 | 1 failed: position not passed | 9/9 | with position, null, absent; warn unchanged at a position | Clean |
| 5.1 | `render-input.test.ts` (new), `render-step.test.ts`, `generate-script.test.ts` | Unit | 101/101 | Module not found; old regexes failed on `input:` | 113/113 | every kind, button and modifiers, focus carry over, multi-focus recording, hostile value escaped, passive and follow-up options, drag next offset | Click, scroll and option helpers moved out of `render-step.ts` |
| 5.2 | `script-prelude-fill.test.ts`, `script-prelude.test.ts`, `settle-prelude.test.ts` (2 new) | Unit | 551/551 (script-generation) | 7 fill tests, 2 arming tests and the hover test failed against the old `rt` | 551/551 | recorded with and without time, human quotes/newline/euro, astral key, reconcile on dropped key and unreadable value, secret absent, acting plan arms at perform, passive plan never arms | `composeInput` added so `script-prelude.ts` stays under 300 lines; `fillField`, `keyPause`, `KEY_DELAY_DIVISOR` removed |
| 5.3 | `generate-script.test.ts` goldens | Unit | 3250/3250 unit | 5 golden byte tests failed | regenerated, 3250/3250 | five recordings | N/A |
| 6.1 | `human-input-pointer.test.ts` (new) + fixtures `input-log-iframe.html`, textarea and password in `input-log.html` | Integration (real Chromium) | N/A (new) | Written after the unit-tested code, so they passed on first run; the fixture and harness errors were fixed first (leftover helper, marker format) | 11/11 | curve, hover and dblclick, check and select without button, second path from the previous end, drag holds the button, HTML5 drop zone, iframe, seeds, budget, drift, no Runtime or Console enable | Shared harness `tests/support/input-scenario.ts` |
| 6.2-6.4 | `human-input-wheel-typing.test.ts` (new) | Integration (real Chromium) | N/A (new) | One failing assertion: marker format (nav line, done carries elapsed) fixed in the test | 9/9 | list, wheel-less box, shadow root, per-character keys, multi-line value, focus carry over, click-in, secret not printed, markers | N/A |
| 6.5 | `tests/e2e/record-replay-roundtrip.test.ts` | E2E | 2/2 | N/A (existing, already adapted in P5) | 2/2 | user types with `pressSequentially`; settled states match | N/A |

## P2 notes and deviation

- Characterization first: seed-7 inter-step waits are `[257,290,885,705,589]`, and after a fill of 4 code points `[589,513,553]`, captured from the old code before the change. They are now asserted against `advanceLegacyKeyDraws(n)`, which draws `n` values from the main stream in human mode only. `perform()` of a fill calls it (not the plan factory), so the order of draws stays the same as before.
- New API: `deriveSeed(seed, key)` (fmix32 of `seed ^ imul(key+1, 0x9e3779b9)`, constants cross-checked with an independent Python implementation) and `timing.inputRandom(ordinal, purpose)` for `APPROACH`, `TYPING`, `WHEEL`, `CARRY`.
- Deviation: `keyPause`, `KEY_DELAY_DIVISOR` and `fillField` stay (marked transitional) until task 4.3, because `rt.fill` still uses them and removing them now would leave the commit without a typing path. Task 4.3 removes them.
- Goldens regenerated (the prelude text is part of every golden) with a scratch script that calls `generateScript` on the same recordings the test uses.

## Status

- All phases done (P0 to P7). Next: sdd-verify.

## P5 notes

- `rt` now exposes `click`, `dblclick`, `check`, `hover`, `select`, `fill`, `scroll` and `drag` as plan factories; `at(offset, { isFollowUp, isPassive, input })` sets the plan's arming, runs the lead before the marker in recorded mode (ending `LEAD_END_MARGIN_MS` before the offset) and leaves arming to the plan. A step without a plan still arms from `at`.
- Existing e2e tests changed because replay now types key by key: the round trip compares the states with the whole name in, and the managed-profile legacy test checks the last report. The user-side `pressSequentially` change planned for 6.5 is still to do.
- Prelude tests that called `rt.fill` or `rt.hover` directly now use plans.

## P6 notes

- The integration tests drive the real runtime in a headless Chromium child process, one scenario each, and read what the fixture page saw from `/__report`. Wheel-less boxes get no wheel dispatch and an exact `scrollTo`; recorded drift stays within 100 ms after the offset.
- Runtime and Console are checked through the methods sent on every session the runtime opens (the event-delivery proof is the P1 pin).
- A shared harness (`tests/support/input-scenario.ts`) keeps each test short.

## Spec and design reconciliation (7.3)

- Design names win for frozen contracts. P0 rewrote three spec statements to match the design: the recorded-mode budget (the lead ends `LEAD_END_MARGIN_MS` before the offset), the wheel scroll (ticks, then the exact isolated-world `scrollTo`) and the visible area (CDP `Page.getLayoutMetrics` only, with a "Metrics unreadable" scenario). The script-generation spec now says arming happens after the approach and before the first press, and passive plans never arm.
- Deviations from the design, all small: an extra `input-budget-prelude.ts` (shared constants and `boundedMs`) and `step-kinds.ts` (moved out of `render-step.ts`), `composeInput` at the end of `input-prelude.ts` to keep `script-prelude.ts` under 300 lines, wheel point candidates computed with both axes enabled, and drag strictness decided as hover on both ends with a manual down and up in `finally`, falling back to `dragTo` without a position.
- Docs: README (human-like input, tuning constants, headless) and SECURITY (input events, bounding boxes, isolated-world reads, no printed values). No `package.json` bump: the task list says it is covered by 0.3.0.
