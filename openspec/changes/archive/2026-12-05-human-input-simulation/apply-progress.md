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
| 3.1 | `tests/unit/script-generation/input-context.test.ts` | Unit | 101/101 (generate-script, render-step) | Module not found | 13/13 | click, dblclick, Tab, Shift+Tab; other target, nth, frame, page, key, intervening action, walk-back, first-action-decides; nextOffset last/null | Moved step kinds into `step-kinds.ts` |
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
- Existing e2e tests changed because replay now types key by key: the round trip compares the states with the whole name in, and the managed-profile legacy test checks the last report. The user-side `pressSequentially` change planned for 6.5 is done (task 6.5).
- Prelude tests that called `rt.fill` or `rt.hover` directly now use plans.

## P6 notes

- The integration tests drive the real runtime in a headless Chromium child process, one scenario each, and read what the fixture page saw from `/__report`. Wheel-less boxes get no wheel dispatch and an exact `scrollTo`; recorded drift stays within 100 ms after the offset.
- Runtime and Console are checked through the methods sent on every session the runtime opens (the event-delivery proof is the P1 pin).
- A shared harness (`tests/support/input-scenario.ts`) keeps each test short.

## Spec and design reconciliation (7.3)

- Design names win for frozen contracts. P0 rewrote three spec statements to match the design: the recorded-mode budget (the lead ends `LEAD_END_MARGIN_MS` before the offset), the wheel scroll (ticks, then the exact isolated-world `scrollTo`) and the visible area (CDP `Page.getLayoutMetrics` only, with a "Metrics unreadable" scenario). The script-generation spec now says arming happens after the approach and before the first press, and passive plans never arm.
- Deviations from the design, all small: an extra `input-budget-prelude.ts` (shared constants and `boundedMs`) and `step-kinds.ts` (moved out of `render-step.ts`), `composeInput` at the end of `input-prelude.ts` to keep `script-prelude.ts` under 300 lines, wheel point candidates computed with both axes enabled, and drag strictness decided as hover on both ends with a manual down and up in `finally`, falling back to `dragTo` without a position.
- Docs: README (human-like input, tuning constants, headless) and SECURITY (input events, bounding boxes, isolated-world reads, no printed values). No `package.json` bump: the task list says it is covered by 0.3.0.

## Phase 8: verify remediation

Verdict of the first verify was FAIL (1 CRITICAL, 7 WARNING, 6 SUGGESTION). Commits: `fix:` wheel lead (C1), `fix:` pointer catch-up, `test:` W1 to W4, S5, S6, `docs:` this phase.

### Findings and fixes

- **C1.** The wheel lead looked up its target with `elementTimeoutMs` and outside the failure race. RED: a scroll target attached 1.5 s after a 600 ms offset printed `::step` +1022 ms late, and a failure at 250 ms aborted 1351 ms later. Fix: `scroll-prelude.ts` takes a `lookupMs` function for the frame hosts, the element dispatch and the session; the wheel lead passes `boundedMs(PROBE_TIMEOUT_MS, deadline, now)`, is skipped below `MOVE_FLOOR_MS`, and `makePlan` races every lead against the failure signal. Audit of the other leads: the pointer approach (`measure` bounded by deadline and `BOX_TIMEOUT_MS`, `settle` trial bounded by `TRIAL_TIMEOUT_MS`), the typing click-in and `clearField` were already bounded; late click and fill targets are pinned. Mutant check: an unbounded `measure` fails the late click and fill tests.
- **New finding while writing the W3 test.** Compressed pointer paths drifted: with a 300 ms gap the second step printed +183 ms late because the fixture reports every move through a synchronous request, so each call outlasted its time slice and the path ran to its natural length. Fix in `pointer-prelude.ts` `runMoves`: inside a window a late call skips the moves it is behind on and always sends the target; without a window it sends every move, so a seed still gives one path in human mode.
- **W1.** `typing-prelude-failure`, `pointer-prelude-failure`, `wheel-prelude-failure` unit tests and `script-prelude-input` kill the 8 guard mutants. Because the wheel lead is now raced as a whole, the wheel tests check that abandoned work makes no further call after the failure instead of only that the lead rejects. A block while typing aborts within 200 ms in human and recorded mode in real Chromium.
- **W2.** M10i, M10m, M08c and M13e are killed (the last by leading plans out of creation order; the generated scripts always lead in creation order, so M13e stays equivalent for them and the test pins the API contract).
- **W3.** Curve threshold 10 px (straight path measures 2.2 px, the seeded curve 79 px); compression test with a 300 ms gap.
- **W4.** Covered target, end of an inner scroller (page stays at `[0, 0]`) and secret evidence tests added; S3c dies.
- **W5.** Decision: keep the attribution (design decision 18). A block that lands during step N's lead comes from what step N-1 started, and a marker printed early would break the "never early" rule. Pinned by `script-prelude-input.test.ts` (error names step 0, no `::step 1` before the lead ends; first step prints `-`; human mode names its own step).
- **W6.** Both specs now describe the drag as hover, press, carry, release, with `dragTo` when there is no position.
- **W7.** Accepted follow-up: the JavaScript held in preludes is not covered by `lint:strict` (`max-params` is exceeded in `controlPoint`, `routeOf`, `overshootEnd`, `naturalDuration`, the wheel `call` and `sendTicks`, `carryDrag` and others, typing `lead` has complexity 11, `armWheelProbe` has 69 lines). No new lint pipeline was built. The functions added in this phase are short (`runMoves` 12 lines, wheel `lead` 12, `lookupMs` closures 1).

### Suggestions

- S1 skipped: `KEY_OVERHEAD_MS` is a tuning value that needs measurement on real pages; the closing fill keeps the value exact and the marker on time, so nothing breaks today.
- S2 applied: Engram spec updated to 10 requirements, the P5 note, the design's open questions (answered by the P1 pins), the 3.1 row (13 tests) and the task count (32 tasks, 31 in the first orchestrator brief; Phase 8 adds 10).
- S3 applied: README says the drag carry runs after the marker, and describes `KEY_MIN_MS` with its real floor (30 ms).
- S4 applied: SECURITY scopes "never printed" to the input runtime.
- S5 applied: eased speed profile asserted on sampled moves (kills the linear-sampling mutant for seeds 1 and 3).
- S6 partly applied: the managed-profile legacy test asserts the whole name is reported exactly once. The R1 mutant (closing fill always runs) still passes there because a same-value fill reports nothing extra in that fixture; R1 stays killed by `record-replay-roundtrip`.

### TDD Cycle Evidence (Phase 8)

| Task | Test file | Layer | Safety net | RED | GREEN | Triangulate | Refactor |
|---|---|---|---|---|---|---|---|
| 8.1 | `human-input-lead-bounds.test.ts`, `wheel-prelude.test.ts`, `scroll-prelude.test.ts`, `input-prelude.test.ts` | Integration + Unit | 565/565 unit | scroll marker +1022 ms, abort 1351 ms | 6/6 and 23/23 | scroll, click, fill; cap, shrinking bound, floor, failure | Naming of `lookupMs` |
| 8.2 | `pointer-prelude.test.ts`, `human-input-pointer.test.ts` | Unit + Integration | 23/23 | 750 ms vs 230 ms bound; integration +183 ms | 24/24, 12/12 | windowed skip, human sends all | Clean |
| 8.3 | four new unit files, `human-input-wheel-typing.test.ts` | Unit + Integration | n/a (new) | guard-removal mutants applied one by one | 6, 4, 5, 6 tests | each wait and call, healthy case | Shared `failure-signal.ts` |
| 8.4 | wheel, input, script-prelude-input, wheel-probe | Unit + Integration | n/a | mutants M10i, M10m, M08c, M13e fail the new tests | all green | margin 0 and 50, two frame widths | Clean |
| 8.5, 8.6 | `human-input-pointer.test.ts`, `human-input-strictness.test.ts`, `pointer-path-prelude.test.ts` | Integration + Unit | n/a | straight-path, linear-sampling and S3c mutants fail | all green | 5 seeds, two secret paths | Clean |

Test summary: about 60 tests added across 11 files; layers Unit and Integration; no approval tests.

## Phase 9: re-verify remediation

Verdict of the re-verify at 1a6c47a was FAIL (2 CRITICAL, 3 WARNING, 3 SUGGESTION). Commits: `fix:` wheel ordering (C2), `fix:` focused-fill clear (C3), `test:` W8 and W9, `docs:` this phase.

### Findings and fixes

- **C2 (real ordering bug of this change).** `mouse.wheel` returns before Chromium applies the tick. In recorded mode the ticks ended at the deadline and `settle` stopped polling there, so `finish` could apply the exact `scrollTo` 1 to 27 ms after the last call and a pending tick landed on top of it (11 of 97 traced runs ended one tick off; 0 of 121 before this change). RED (`wheel-prelude.test.ts`, virtual clock, a fake wheel whose delta lands 20 to 90 ms after its call): the element ended at 1000 or 1100 instead of 900. Fix in `wheel-prelude.ts`:
  1. `WHEEL_SETTLE_RESERVE_MS` (90): the ticks end that long before the lead's deadline, and the approach ends before the ticks.
  2. `sendTicks` answers the position the ticks sent lead to; `settle` polls until the element is there (or, when unknown because the box takes no wheel or the position is unreadable, until it stops changing), bounded by `WHEEL_SETTLE_MAX_MS` and by the deadline with room for two reads when a tick ran late.
  3. `finish` applies `scrollTo`; after a scroll that sent ticks it waits `WHEEL_READBACK_MS` (40), reads the position back through the new `positionOf` in `scroll-prelude.ts` (isolated world only: a position probe through the existing dispatch technique, `readWindowPosition` for the page) and applies `scrollTo` once more when it differs.
  4. Below `MOVE_FLOOR_MS + WHEEL_SETTLE_RESERVE_MS` the wheel is skipped and the plain `scrollTo` runs.
  Design decision 11 and open question 2 were wrong ("the exact finish does not depend on the settle poll") and are corrected.
- **C3.** `clearField` computed one `boundedMs(...)` and used it for both `inputValue` and `fill('')`, so a missing field spent the window twice (marker +537 to +543 ms in 4 of 4 runs). RED: `typing-prelude.test.ts` (a field whose calls wait for their timeout) and `human-input-lead-bounds.test.ts` with a focused fill (+543 ms). Fix: the bound is computed right before each call. Mutant C1m (unbounded clear) now fails three tests. The "skip `fill('')` when `inputValue` failed" option was not taken because an unreadable field (contenteditable) must still be cleared.
- **W8.** The late-target integration tests also check the action after the marker: list at 400, click counted, value typed; a focused fill was added.
- **W9.** The compression check compares against a human-mode run with the same seed, which sends every planned move, instead of a second timed run. 3 of 3 runs under 12 busy loops passed.
- **S7.** Design decision 18 now gives the marker rule as the reason.
- **S8.** `withSession({ page, chain, lookupMs }, run)` has two parameters.
- **S9 (the flake).** The Phase 8 notes named "restores the exact position of elements in open and nested shadow roots", but #deep in that recording cannot get a wheel tick (113 traced runs, none). The test that failed 1 in 12 was its sibling `generated-script.test.ts` > "scrolling > inside shadow trees > runs nothing in the main world: no page API call, no new global or property". It was C2, and it is fixed by the cause (the test is unchanged).

### Honest note on the RED for C2

The ordering could not be made to fail deterministically in a real browser: a recorded multi-step scroll of an inner list with a slow wheel listener (`human-input-wheel-typing.test.ts`, "ends exactly on every goal of recorded scrolls…") passed at 1a6c47a in 3 of 3 runs, so it is a guard and not a RED. The deterministic RED is the virtual-clock unit test above. The browser-level evidence is the re-verify's probes (a lone wheel then `scrollTo` within 5 ms ended one tick off in 6 of 10 trials) and a 40-run loop of the sibling shadow-tree recording after the fix (40 of 40 exact).

### TDD Cycle Evidence (Phase 9)

| Task | Test file | Layer | Safety net | RED | GREEN | Triangulate | Refactor |
|---|---|---|---|---|---|---|---|
| 9.1 | `wheel-prelude.test.ts`, `scroll-prelude.test.ts`, `wheel-prelude-failure.test.ts` | Unit | 47/47 | 11 failed (`[0, 1000]` and `[0, 1100]` against `[0, 900]`) | 47/47 then +3 `positionOf` tests | lags 20, 40, 70, 90 ms; dropped tick; human mode; read-back at 110 ms; no read-back without a tick; one read-back per scroll; bounded wait | `withSession` options object |
| 9.2 | `typing-prelude.test.ts`, `human-input-lead-bounds.test.ts` | Unit + Integration | 20/20, 7/7 | +2 s of waits (2000 against 1638), marker +543 ms | 22/22, 8/8 | missing field, per-call bound; C1m mutant fails 3 tests | none |
| 9.3 | `human-input-lead-bounds.test.ts` | Integration | 8/8 | n/a (strengthened assertions) | 8/8 | four plans | none |
| 9.4 | `human-input-pointer.test.ts` | Integration | 12/12 | failed under load before (37 against 36, 50 against 47) | 12/12 idle, 3/3 under 12 busy loops | n/a | none |

### Gate results

- `pnpm quality` run 1: exit 0 (354 files passed, 2 skipped; 4035 tests passed, 7 skipped).
- `pnpm test:coverage`: exit 0, 98.15% statements, 94.83% branches, 98.37% functions, 98.99% lines.
- `pnpm build`: exit 0.
- `pnpm quality` run 2: exit 0 (4035 passed, 7 skipped). Run 3: exit 0 (4035 passed, 7 skipped). Neither run showed the shadow-tree failure or the pointer compression failure.
- A 40-run loop of the shadow-tree recording (#deep alone at 200 ms) on the final tree: 40 of 40 exact (the re-verify measured 7 of 20 ticking runs off by one tick before the fix).

## Phase 10: re-verify round 2 remediation

Verdict of the round-2 re-verify at 2da6335 was FAIL (1 CRITICAL, 4 WARNING, 4 SUGGESTION). Commits: 4cdcceb `fix:` (C4, C2j), 37b719d `fix:` (W12), ce9bec0 `fix:` (S10, S11, S12, S13), ac79d00 `test:` (W11), and the `docs:` commit of this phase.

### Findings and fixes

- **C4.** The read-back after a wheel looked the element up with the strict element timeout (10 s in generated scripts), so a page that removed the scrolled element delayed every later step by about 9 s. RED: `scroll-prelude.test.ts` (a 7 ms and a 9 ms lookup came out as 100), `wheel-prelude-finish.test.ts` (a read-back of a vanished element took 10 040 ms against a 100 ms budget) and `human-input-vanishing-target.test.ts` (next marker at 3571 ms against 2500 ms). Fix: `lookupMs` is required by `withSession`, `probeElement` and `positionOf` (no default); only the step's own `scrollTo` keeps the strict timeout, by name; the read-back passes `WHEEL_READBACK_LOOKUP_MS` (50 ms). Audit of every call reachable from a lead or a finish: `lead` passes `boundedMs(PROBE_TIMEOUT_MS, deadline, now)` to `withSession` and `probeElement`; `finish` passes the read-back bound to `positionOf` and (W12) to `scrollWithin`; the only strict call left is the plain `scrollTo`. The in-page test support loaders mirror the signatures so a missing bound is a type error.
- **C2j.** A test that the read-back rethrows when the replay failed, and one that swallows any other failure. Mutant C2j (swallow everything) now fails the first.
- **W12 (owner decision, design 21).** Implemented as decided. A first attempt failed: the page removes the list in its scroll handler and a detached element reads `[0, 0]`, so the settle never saw the goal. The wheel probe now keeps the position of the last `scroll` event of its target (capture listener on the target, before the page's own) and `readWheelPosition` answers it for a detached element. `finish` applies a bounded `scrollWithin` when the settle saw the recorded position, and treats a gone element as done. Gone before the position was reached keeps the strict `scrollTo` failure. Spec scenarios for both cases and for the read-back were added.
- **W11.** `generated-script-wheel-ticks.test.ts` replays the 600 ms #deep recording five times through the generated script; `scroll-shadow.html` now counts wheel events so the test also asserts that the runs really wheeled. Without the C2 fix (the four wheel preludes of 1a6c47a in a scratch copy) it failed 8 of 8 loops (`[0, 317]` against `[0, 217]`); with the fix it passed 6 of 6 loops. It takes about 11 s. It does not kill the C2a mutant (no read-back): the settle alone is enough there, and the unit tests cover the read-back.
- **S10.** The settle allowance is `min(now + 2 polls, deadline + LEAD_END_MARGIN_MS)`.
- **S11.** `fitWheel` and the new `wheelSpanMs` count `WHEEL_CALL_COST_MS` (15 ms, the median of 498 measured `mouse.wheel` calls; p90 54 ms) per tick; the ticks start that much earlier and the approach ends before them. The last tick is no longer dropped.
- **S12.** Three tests on a last tick that returns just past the deadline (reads twice inside the margin, does not read twice past it, does not poll after it). Mutants C2e (no allowance) and the pre-S10 allowance both die.
- **S13.** `WHEEL_STABLE_MS` (150 ms): without a deadline, a position that has stayed put that long short of the expected one ends the settle. In a recorded window the stop is not applied: the deadline is the bound, waiting costs nothing and a slow tick (up to 158 ms measured under long tasks) keeps all its time.
- **W10 (optional), not done.** A single re-apply was always enough in 204 forced races; the bounded loop would add 30 to 40 ms per corrected scroll for a window nothing measured, and the read-back already runs one poll plus a lookup after the exact scroll. Recorded as an accepted residual.

### Test support changes

The unit rig of `wheel-prelude.test.ts` moved to `tests/support/wheel-rig.ts` (the test file would have passed 800 lines). It gained per-call `wheelCostMs` and `landingLagMs` functions, `maxScroll`, `isElementGone` and `isReadBackGone`. C4, C2j, W12 and S11 unit tests live in the new `wheel-prelude-finish.test.ts`.

### TDD Cycle Evidence (Phase 10)

| Task | Test file | Layer | Safety net | RED | GREEN | Triangulate | Refactor |
|---|---|---|---|---|---|---|---|
| 10.1 | `scroll-prelude.test.ts`, `wheel-prelude-finish.test.ts`, `human-input-vanishing-target.test.ts` | Unit + Integration | 13/13, 47/47 | 100 against 7, 10 040 against 100 ms, 3571 against 2600 ms | all green | read-back bound, scroll bound, strict step scroll; failure rethrown and other failure swallowed | rig extracted |
| 10.2 | `wheel-prelude-finish.test.ts`, `wheel-probe.test.ts`, `human-input-vanishing-target.test.ts` | Unit + Integration | 47/47, 13/13 | step failed after the element timeout; detached element read `[0, 0]` | all green | gone before the position, stopped short, no tick, replay failure | none |
| 10.3 | `wheel-prelude.test.ts`, `wheel-plan-prelude.test.ts` | Unit | 55/55 | `[30, 30]` polls after the margin; 420 ms against 210; last tick dropped (800 of 900) | all green | three late-tick cases, human and recorded stop, three plan fits | none |
| 10.4 | `generated-script-wheel-ticks.test.ts` | Integration | n/a (new) | fails 8 of 8 loops at 1a6c47a | 6 of 6 loops pass | five runs per loop | none |

### Gate results

- `pnpm quality` run 1 and run 2: exit 0 (357 files passed, 2 skipped; 4073 tests passed, 7 skipped).
- `pnpm test:coverage`: exit 0, 98.15% statements, 94.83% branches, 98.37% functions, 98.99% lines.
- `pnpm build`: exit 0.

## Phase 11: remediation round 4 (reconstructed in round 5, C7)

Honest note: this table was missing after round 4. It is rebuilt from the git history. Test and code of each group share a commit, so a separate RED observation was not captured, except for 11.1 (marker 22 of 30 late) and 11.7 (typed value in the call log).

### TDD Cycle Evidence (Phase 11)

| Task | Test file | Layer | RED | GREEN | Refactor |
|---|---|---|---|---|---|
| 11.1 | `wheel-prelude-deadline.test.ts`, `generated-script-busy-wheel.test.ts` | Unit + Integration | lead 150 ms past the deadline; 22 of 30 markers late | at most +4 ms | none |
| 11.7 | `human-input-strictness.test.ts`, `failure-prelude.test.ts` | Integration + Unit | value printed through the call log | first line only | none |
| 11.8 | `typing-prelude.test.ts`, `human-input-wheel-typing.test.ts` | Unit + Integration | not captured separately | Shift+Enter | none |
| 11.9 | `wheel-prelude.test.ts`, `wheel-plan-prelude.test.ts`, `wheel-probe.test.ts` | Unit | not captured separately | pass | none |
| 11.10 | typing tests | Unit | not captured separately | pass | none |
| 11.11 | `generate-script.test.ts`, `settle-prelude.test.ts`, `render-step.test.ts` | Unit | not captured separately | pass | none |
| 11.12 | `pointer-path-prelude.test.ts`, `input-prelude.test.ts`, `pointer-prelude.test.ts` | Unit | not captured separately | pass | none |
| 11.13 | `render-input.test.ts`, `wheel-prelude.test.ts` | Unit | not captured separately | pass | none |
| 11.14 | none (dead code removed) | n/a | n/a | n/a | shared wait extracted |
| 11.15 | `prelude-limits.test.ts`, `input-prelude.test.ts`, `wheel-prelude-failure.test.ts`, `scroll-prelude.test.ts` | Unit | not captured separately | pass | option objects |

## Remediation round 4

Branch `fix/human-input-r4` from d464903; the commit list and the finding for each commit are in tasks.md, phase 11. Decisions 2, 11, 13, 15, 17 and 21 and the constants table of design.md describe the result.

### Notes

- C5 needed a `timeout` port on `createWheeling` (production passes `sleep`), because a virtual sequential clock cannot race a lead against a timer. `tests/support/concurrent-clock.ts` drives timers by the virtual time.
- B13: the probe arms before the planned distance is known, so hasX/hasY cannot come from it; the dead settings were removed instead.
- B16: `stateOf` kept on purpose.
- Known limits, documented in the design: a page listener registered earlier on the same window or shadow root runs before the probe's capture listener (W13); the last tick is still dropped in about 9% of idle runs at 600 ms and the read-back makes the result exact.

## Phase 12: remediation round 5

Branch `fix/human-input-r5` from 9f65d0d; the commit list is in tasks.md, phase 12. Rejected or partial: the wheel flake of `human-input-wheel-typing` was not reproduced (poll hardening is defensive); AGENTS.md is untouched and design decision 17 now matches its limits; a late tick landing after the single read-back remains a documented limit.

### TDD Cycle Evidence (Phase 12)

Safety Net (added in round 6, W19): round 5 did not record a per-file run before each change. Every modified test file was green in the full suite at 5ec8c9c, where the round-4 verify gate exited 0, and 5ec8c9c is an ancestor of 9f65d0d, the base of round 5. The column lists what each commit added and modified, from `git show --name-status`. The five goldens changed in every prelude commit and are left out. Corrections from round 6: the 12.6 `vertical-rl` triangulation had no test in round 5, and the 12.8 RED cell was missing the typing `lead`.

| Task | Test file | Layer | Safety Net | RED | GREEN | Triangulate | Refactor |
|---|---|---|---|---|---|---|---|
| 12.1 C6 | `human-input-plain-drag.test.ts`, `pointer-prelude.test.ts` | Integration + Unit | new: `human-input-plain-drag`; modified: `pointer-prelude` | marker +743 ms | within window | short lookup, kept point forgotten | none |
| 12.3 W16 | `input-prelude.test.ts`, `generated-script-busy-click.test.ts` | Unit + Integration | new: `generated-script-busy-click`; modified: `input-prelude`, `wheel-prelude-failure` | 10 of 30 clicks over +100 (up to +104) | 0 of 30 | failure cancels the pace timer | `waitForLead` |
| 12.4 B2-1 | `generated-script-wheel-compressed.test.ts`, `wheel-prelude.test.ts` | Integration + Unit | new: `generated-script-wheel-compressed`; modified: `wheel-prelude` | 0 of 8 runs sent ticks | ticks sent | span comparison kills mutant B3c | rig `glideCostMs` |
| 12.5 B2-2 | `generate-script.test.ts`, `settle-prelude.test.ts` | Unit | modified: `generate-script`, `settle-prelude` | no `isPassive` | passive tab | follow-up tab still arms | none |
| 12.6 B2-4, S9, S10 | `human-input-wheel-rtl.test.ts`, `wheel-prelude*.test.ts`, `scroll-prelude.test.ts`, `wheel-probe.test.ts` | Integration + Unit | new: `human-input-wheel-rtl`; modified: `wheel-probe`, `scroll-prelude`, `wheel-prelude`, `wheel-prelude-deadline` | 0 wheels | wheels | `min` for `#list` and `#rtl`, and a negative offset. Corrected: round 5 had no `vertical-rl` test. `wheel-probe-origin.test.ts` (round 6) now backs it: the `vertical-rl` box passes at the round-5 code, the `vertical-rl` body did not (S12) | `prepare`, `approach` |
| 12.7 B2-5 | `render-input.test.ts`, `js-literal.test.ts` | Unit | modified: `render-input`, `js-literal` | 4 failures | pass | true, false, string, number | none |
| 12.8 B2-6 | `prelude-limits.test.ts` | Unit | modified: `prelude-limits` | wheelOn 13, at 13, parseHandoff 17, typing `lead` 12 | within 10 | no stale exemption | splits |
| 12.10 S2, S3 | `replay-runner-debug.test.ts` | Unit | new: `replay-runner-debug`; modified: `replay-runner`, `replay-runner-certificate`, `launch-replay` | 5 failures | pass | upper, lower and mixed case | none |
| 12.11 S4, S7 | `human-input-line-break.test.ts`, `typing-prelude.test.ts` | Integration + Unit | new: `human-input-line-break`; modified: `typing-prelude`, `typing-prelude-failure`, `script-prelude-fill`, `wheel-prelude` | Shift+Enter in a single-line input | no break | textarea, contenteditable, input | `hasLines` |
| 12.13 S11 | `script-prelude.test.ts`, `settle-prelude.test.ts` | Unit | modified: `script-prelude`, `settle-prelude` | timer dependent | 0 of 6 failures under load | none | none |
| 12.14 flake | `human-input-wheel-typing.test.ts` | Integration | modified: `human-input-wheel-typing` | 1 of 20 failed | 0 of 20 | n/a | none |

## Phase 13: remediation round 6

Branch `fix/human-input-r6` from 2f7e398. The commit list is in tasks.md, phase 13. On the owner's instruction the full gate is left to CI. Locally, only the touched test files ran, headless, with `BROWSER_RECORDER_SCRATCH_SWEPT=1`. The pre-commit hook (ESLint, typecheck, build) ran on every commit.

### TDD Cycle Evidence (Phase 13)

Safety Net: the existing tests of each touched file ran in the same run as the RED, and only the new tests failed. Counts are from that run.

| Task | Test file | Layer | Safety Net | RED | GREEN | Triangulate | Refactor |
|---|---|---|---|---|---|---|---|
| 13.1 C8 | `input-prelude.test.ts`, `human-input-leftover-failure.test.ts` | Unit + Integration | `input-prelude`: 40 passed with the 4 new failures (44); integration file new | unit: 4 of 4 kinds failed with `promise resolved "undefined" instead of rejecting`. Integration: `expected [ 'strict click after the failure' ] to strictly equal []`, and, with the landing wait, 3 press events (down, up, click) | 44 of 44; integration 3 of 3 runs | a cut lead that ended before the failure still acts; failure test for click, fill, scroll and drag | `rethrowLeftover` moved out of `makePlan` (40-line limit) |
| 13.2 N1 | `typing-prelude.test.ts`, `human-input-recorded-typing.test.ts` | Unit + Integration | `typing-prelude`: 38 passed with the 1 new failure (39) | probe `["keydown:A","keyup:A","keydown:d","keyup:d","keydown:a"]`, no `keyup:a`. Unit: the last key bound was missing `"a"`. Integration: `keyup:o`, `keyup:a`, `keyup:c` missing in 5 of 5 runs (`hola mundo`, `Ada`, `abc`) | 1 of 1, 3 runs | three values, last key before the deadline | none |
| 13.3 C9 | `typing-prelude.test.ts`, `typing-prelude-failure.test.ts`, `human-input-self-submitting-field.test.ts` | Unit + Integration | 41 passed with the 3 new failures (44, two files). `script-prelude-fill` caught the change (6 failures: its fake field had no `count`) and was fixed | unit: `Error: not found`, `Timeout 30000ms exceeded`, wrong call order. Integration: 4 of 4 failed with `locator.fill: Timeout 3000ms exceeded`. With C9 but without N1, 2 recorded runs still failed, which exposed N1 | 116 then 126 passed across the six typing files; integration 4 of 4 | removed field and navigation; recorded and human; field gone before the last key stays a failure; field still there with another value still fills; an unguarded `count()` fails `ends the check for a field that went away at once` | `isGoneAfterTyping` |
| 13.4 S12 | `wheel-probe-origin.test.ts`, `human-input-wheel-origin.test.ts` | Integration | both files new; `wheel-probe.test.ts` green in the GREEN run (36 of 36 over two files) | 6 of 12 failed (column-reverse, row-reverse, row-reverse rtl, column-reverse vertical-rl, rtl body, vertical-rl body). Human mode: `expected 0 to be greater than 0` wheels, 3 of 3 | 12 of 12; 3 of 3 | flips that cancel (row-reverse rtl, column-reverse vertical-rl), a box already below zero, an rtl root, a plain box and page | `startsBelowZero`, `flowStyleOf` |
| 13.5 S18 | `render-input.test.ts` | Unit | `js-literal` green in the same run; `render-input`: only the 2 new tests failed | `Expected: "Expected checked of the event at index 0 to be a boolean"`, `Received: "Expected checked to be a boolean"` (index 0 and 3) | 65 of 65 | index 0 and 3 | `renderCheck` |
| 13.6 S14 | `generated-script-busy-click.test.ts` | Integration | test-only change | n/a (assertion tightened, product unchanged) | 1 of 1 | never early, ceiling 250 ms | none |
| 13.7 S16 | `settle-prelude.test.ts` | Unit | test-only change | n/a (upper bound restored) | 31 of 31 | none | none |
| 13.8 S15 | `create-app-services.test.ts`, `create-app-services-replay.test.ts` | Integration | 48 tests before the split | n/a (move only) | 48 tests after, over two files | n/a | split |

### Notes

- N1: Patchright `keyboard.press` waits out the hold inside the call with `progress.wait`. When the call times out there, it skips the key up. A recorded fill ends its typing at the lead deadline, so the bound of its last key was about its hold, and the key stayed down. `KEY_RELEASE_MS` gives every key call at least its hold plus 50 ms. The last key can therefore end past the lead deadline: by its round trips in practice, and at most by its hold plus 50 ms (about 140 ms with the longest hold of 90 ms; corrected in round 7, S21). Only the part beyond `LEAD_END_MARGIN_MS` (25 ms) reaches past the offset. The step stops waiting for the lead at its offset anyway, so the marker stays on time, and the rest of the lead runs on before the action (decision 19).
- C9: the owner decided. A navigation that starts while the field is read makes the read wait until its own bound (`KEY_TIMEOUT_MS`), so the finish can take about 1 s longer in that race. The second `count()` then counts the fill as done.
- S12 cause: Chromium takes the writing mode and direction of the viewport from the body, not from the root element. The probe read the root element. In a flex container, `row-reverse` flips the inline axis and `column-reverse` flips the block axis, and each flip cancels an rtl or vertical-rl flip.
- S19: kept. See tasks.md 13.9.
- S16: the 1500 ms poll of `human-input-wheel-typing.test.ts` is in the CI fixer's area. It ends as soon as the list reaches its goal, so it cannot hide a list that a late tick left away from the goal. It can only hide a settle that is slower than the step, and the settle unit test bounds that again (13.7).
- Handed to the CI fixer: the wheel-compressed test title (S14), the 827-line `wheel-prelude.test.ts` (S15) and the poll above (S16).
- S20 was skipped on instruction: the plain-drag `rest` is in the CI fixer's area.
- Phase 11 rows 11.8 to 11.15 stay "not captured separately". A RED cannot be observed after the fact, and rebuilding one from history would not be real evidence.

## Phase 14: remediation round 7

Branch `fix/human-input-r7` from 1e1ec95. The commit list is in tasks.md, phase 14. Task 13.12 (Gate) stays open: the orchestrator ticks it when CI is green. Locally, only the touched test files ran, headless, with `BROWSER_RECORDER_SCRATCH_SWEPT=1`.

### TDD Cycle Evidence (Phase 14)

| Task | Test file | Layer | Safety Net | RED | GREEN | Triangulate | Refactor |
|---|---|---|---|---|---|---|---|
| 14.1 W21 | `typing-prelude.test.ts`, `human-input-self-submitting-field.test.ts` | Unit + Integration | `typing-prelude` files: 46 existing tests passed in the RED run | unit: `promise rejected "Error: Target page, context or browser ha..." instead of resolving` (page closed after the last key); integration, popup that closes itself: `failed: locator.fill: Target page, context or browser has been closed`, in both modes. A first GREEN (closed check after `count`) still failed the integration test: the call of the last key itself rejects, which `pressOne` now handles for the last key only | unit 51 of 51 (5 new); integration 6 of 6 | closed after the last key (count and read fail), the last key's own call failing, a count that fails on an open page stays strict, a page closed before the last key stays strict | `pressOne` extracted from `typeKeys` |
| 14.2 S21 | design.md, apply-progress.md | Docs | n/a | n/a | wording only | n/a | none |
| 14.3 S22 | `input-prelude.test.ts` split into `input-prelude-drag.test.ts` and `input-prelude-lead.test.ts`; rig in `tests/support/input-prelude-rig.ts` | Unit | 45 tests before | n/a (move only) | 45 tests after, over three files (283, 138 and 192 lines) | n/a | split |
| 14.4 S23 | `human-input-self-submitting-field.test.ts` | Integration | file green before | n/a (assertion added; the navigate variant now has a next step, which is on its offset +0..+100 ms in recorded mode) | 6 of 6 | remove and navigate variants share `expectOnOffset` | helper |

### Notes

- W21 decision (owner autonomy): a page or popup that closes after the last key counts as a done fill, like a removed field or a navigation. A plain Patchright `fill` passes on such a page. The check is `page.isClosed()` after a failing count, not a blanket catch.
- Generated goldens were regenerated for the typing change and for the wheel change of `ci-portability-fixes` (task 15).
