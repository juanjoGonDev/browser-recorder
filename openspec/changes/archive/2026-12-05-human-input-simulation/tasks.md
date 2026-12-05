# Tasks: Human-like input during replay

Order: applied after `replay-run-log` (owns `createRuntime(context, { close })`, `rt.fail`, `failure`, `createScrolling`, `traceSessions`). The design wins over the spec; Phase 0 fixes the spec first.

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | 5000-7000 (about 60% tests) |
| 400-line budget risk | High, accepted: AGENTS.md sets no review budget |
| Chained PRs recommended | No |
| Suggested split | Single PR #22, one commit per phase |
| Delivery strategy | single-pr |
| Chain strategy | size-exception |

Decision needed before apply: No
Chained PRs recommended: No
Chain strategy: size-exception
400-line budget risk: High

### Suggested Work Units

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| P0 | Spec reconciled to design | PR #22 | N/A: docs | N/A: docs | Revert commit |
| P1 | Pin risky assumptions | PR #22 | `pnpm vitest run tests/integration/script-generation/input-protocol-pins.test.ts` | headless Patchright + `traceSessions` | Revert commit |
| P2 | Seed split | PR #22 | `pnpm vitest run tests/unit/script-generation/timing-prelude.test.ts` | N/A: pure | Revert commit |
| P3 | Pure preludes and rules | PR #22 | `pnpm vitest run tests/unit/script-generation` | N/A: pure | Revert commit |
| P4 | Runtime preludes | PR #22 | `pnpm vitest run tests/unit/script-generation` | `runNodeModule` fakes | Revert commit |
| P5 | Generation wiring and goldens | PR #22 | `pnpm vitest run tests/unit/script-generation` | goldens | Revert commit |
| P6 | Integration and e2e | PR #22 | `pnpm vitest run tests/integration/script-generation tests/e2e/record-replay-roundtrip.test.ts` | headless vs `input-log*.html` | Revert commit |
| P7 | Docs and gate | PR #22 | `pnpm quality` | `pnpm build` | Revert commit |

Rule for every task: RED test first (watch it fail for the right reason), GREEN minimum, then a triangulation case; headless only (`BROWSER_RECORDER_HEADLESS=1`); lint limits (40-line functions, 300-line files, complexity 10, depth 3, 3 params); no new runtime dependency. Determinism tests run in human mode or with generous gaps. New JS lives in `String.raw` preludes under `src/script-generation/domain/`.

## Phase 0: Spec reconciliation (commit: `docs: reconcile human-input-simulation spec with design`)

- [x] 0.1 `specs/human-input-simulation/spec.md`, requirement "Recorded-mode budget": typing and wheel end at their own offset, approach ends at its offset, only drag carry is bounded by `nextOffsetMs`; drop "last step natural"; rewrite "Compression" and "Fallback" around the gap before the fill; drop "Last step".
- [x] 0.2 Same file, "Wheel scroll": no wheel when no point qualifies or no progress, `scrollTo` always finishes, outer page unchanged; rewrite "Non-wheel box". "Per-page pointer position": visible area from CDP `Page.getLayoutMetrics` only, no recorded display, failed read means no motion.
- [x] 0.3 `specs/script-generation/spec.md`: scenario "Click navigation still armed with motion" becomes armed after the approach, before the first press; arming rules for passive scroll/hover; keep every other scenario.
- [x] 0.4 Readback: grep both files for the four old phrasings; none remain.

## Phase 1: Pin assumptions (commit: `test: pin protocol assumptions for input simulation`)

- [x] 1.1 Re-read `script-prelude.ts` (line budget), goldens, replay-run-log's `scroll-prelude.ts`, `failure-prelude.ts`, `evidence-prelude.ts`, `tests/support/traceSessions`; record the real state in apply-progress.
- [x] 1.2 `tests/fixtures/site/input-log.html` (listeners report moves, buttons, wheel, keys to `/__report`) + `tests/support/load-input-preludes.ts`.
- [x] 1.3 `tests/integration/script-generation/input-protocol-pins.test.ts`. RED: `Page.getLayoutMetrics` via `newCDPSession` enables neither `Runtime` nor `Console`, works with `viewport: null`; triangulate a `trial` click with `position` enables neither.
- [x] 1.4 Same file. RED/pin: after a smooth wheel, an isolated-world `scrollTo` ends exact; triangulate scrolling that never reaches target. On failure, stop and amend design (open questions 1 and 2).

## Phase 2: Seed streams (commit: `refactor: split input randomness from the inter-step stream`)

- [x] 2.1 `tests/unit/script-generation/timing-prelude.test.ts`: characterization array of seed-7 waits captured BEFORE the change (also with human fills advancing `LEGACY_KEY_DRAWS`). Replace the `keyPause` test.
- [x] 2.2 RED: `deriveSeed` (fmix32) and `inputRandom(ordinal, purpose)`; independent by ordinal and purpose, same seed gives same values; triangulate seed 8 differs. GREEN in `timing-prelude.ts`; remove `keyPause`, `KEY_DELAY_DIVISOR`, `fillField`.

## Phase 3: Pure modules (commit: `feat: add pure pointer, typing and wheel planning`)

- [x] 3.1 `input-context.ts` + test: click or dblclick on same page and target, Tab or Shift+Tab gives `isFocused`, walk back over follow-ups and passive; triangulate different target, intervening action, and `nextOffsetMs`.
- [x] 3.2 `pointer-path-prelude.ts` + test (`new Function`, injected `random`): inner point strictly inside over many seeds, not collinear, steps grow with distance, overshoot stays in box, fixed `PATH_DRAWS`, clamps, compression.
- [x] 3.3 `typing-rhythm-prelude.ts` + test: gap after space and punctuation above median, fixed draws per key, compression, below `KEY_FLOOR_MS` returns null.
- [x] 3.4 `wheel-plan-prelude.ts` + test: delta sum equals distance, no tick exceeds remainder, `WHEEL_MAX_TICKS`, floor null.

## Phase 4: Runtime (commit: `feat: add input plans for pointer, typing and wheel`)

- [x] 4.1 `scroll-prelude.ts` + `wheel-probe-prelude.ts`: generic arm/read/release probe and session helper; `scrollTo` reuses them (existing tests stay green). RED: shadow-piercing clear point; none gives null.
- [x] 4.2 `pointer-prelude.ts` (fakes, injected `now`/`sleep`): per-page state, CDP metrics failure means no motion, moved box gives plain action, failed trial gives plain action, throwing move still acts; triangulate iframe main-frame coordinates, new page no state.
- [x] 4.3 `typing-prelude.ts`: click-in only when not focused, clear only when non-empty, first throw stops, `perform` falls back to `fill`; secret value absent from output. Update `script-prelude-fill.test.ts` (recorded mode now types). (the `rt.fill` wiring, the removal of `fillField` and the `script-prelude-fill.test.ts` update moved to 5.2)
- [x] 4.4 `wheel-prelude.ts`: no progress stops wheel, always ends with `scrollTo`, no point means `scrollTo` only.
- [x] 4.5 `input-prelude.ts` (`createInput`, `guard`, arming): arm once right before the first acting event, passive plans never arm; `failure` aborts lead and `perform` at once; drag releases button in `finally`; recorded lead ends `LEAD_END_MARGIN_MS` before offset, human runs lead in `perform`; below floors, instant action.
- [x] 4.6 `hover-prelude.ts`: optional position; `::warn` unchanged.

## Phase 5: Generation (commit: `feat: generate input plan lines and regenerate goldens`)

- [x] 5.1 `render-input.ts` + test, `render-step.ts`, `generate-script.ts`: `const inputN = rt.<kind>(...)`, `rt.at(offset, { [isPassive,] input })`, `rt.mark(N)`, `await inputN.perform()`; byte-identical across environments.
- [x] 5.2 `script-prelude.ts` wires `createInput` and the `at` option within 300 lines.
- [x] 5.3 Regenerate `tests/unit/script-generation/goldens/*`; update `generate-script.test.ts` regexes and `generate-script-certificate.test.ts`.

## Phase 6: Integration and e2e (commit: `test: cover human input against logging fixtures`)

- [x] 6.1 `input-log-iframe.html`, `input-log-wheel.html`; integration: curved paths before click, hover, dblclick, check; drag holds button while carrying; select sends no button event; iframe point in main-frame coordinates; second step starts at previous end.
- [x] 6.2 Wheel: inner list exact, outer page unchanged; non-wheel box gets no wheel and exact `scrollTo`; shadow root exact.
- [x] 6.3 Typing: one keydown and keyup per character, value `a"b\n€` exact, click skipped after same-target click or Tab, password value absent from output and evidence.
- [x] 6.4 Budget and determinism: drift within ±100 ms; short gaps run instant actions; seed 7 gives equal logs twice and seed 8 differs; `traceSessions` shows no `Runtime`/`Console`; markers unchanged; `generated-script.test.ts` still holds.
- [x] 6.5 `tests/e2e/record-replay-roundtrip.test.ts`: user types with `pressSequentially`; recorded and replayed reports match.

## Phase 7: Docs and gate (commit: `docs: document human-like input and finish gate`)

- [x] 7.1 `README.md`: human-like pointer, wheel and typing, tuning constants, headless note.
- [x] 7.2 `SECURITY.md`: input events, bounding boxes and isolated-world wheel reads only; typed values never printed.
- [x] 7.3 Record spec and design reconciliation in apply-progress; no `package.json` bump (covered by 0.3.0).
- [x] 7.4 Gate: `pnpm quality`, `pnpm test:coverage`, `pnpm build`.

## Phase 8: verify remediation (commits: `fix:`, `fix:`, `test:`, `docs:`)

- [x] 8.1 C1. RED `human-input-lead-bounds.test.ts`: a late scroll target keeps `::step` within ±100 ms (failed at +1022 ms) and a failure during the lead aborts within 150 ms (failed at 1351 ms); late click and fill targets triangulate. GREEN: `lookupMs` through `scroll-prelude.ts` (`framesOf`, `probeElement`, `withSession`), wheel `lead` bounded by `boundedMs(PROBE_TIMEOUT_MS, deadline, now)`, skipped below `MOVE_FLOOR_MS`, and the whole lead raced against the failure signal in `makePlan`. Audit: the pointer approach (`measure`, `trial`) and the typing click-in and clear were already bounded by the deadline.
- [x] 8.2 W3 finding. RED: a compression test with a gap of 300 ms drifted +183 ms in the logging fixture (each move waits for a synchronous report, so a slow call stretched the path). GREEN: inside a window `runMoves` skips the moves it is late for and always sends the target; without a window every move is sent, so the seed still gives one path. Triangulated by a human-mode test.
- [x] 8.3 W1. Failure-racing tests that kill M12a to M12f, M12h and M12j, plus a block while typing in both modes (unit and real Chromium).
- [x] 8.4 W2. Tests for M10i (wheel stops past its deadline), M10m (lead margin at `rt.at`), M08c (a frame is a scroller) and M13e (plan number fixed at creation). All four mutants now die.
- [x] 8.5 W3. Curve check at 10 px (a straight path bends about 2 px) and the compression test above.
- [x] 8.6 W4. Covered target keeps the strict timeout, a list wheeled to its end leaves the page where it was, a typed secret is in no evidence file or output of a failing replay, and not on the typing error path (S3c dies).
- [x] 8.7 W5 and W6. Attribution of a lead failure to the previous step is kept and pinned by test (design decision 18, spec "Recorded-mode budget"); the drag wording in both specs now describes the hover, press, carry and release path.
- [x] 8.8 W7. The JavaScript inside the preludes stays outside the lint gate: recorded as an accepted follow-up in apply-progress. The new functions (`runMoves`, wheel `lead`, `lookupMs`) are under 15 lines each.
- [x] 8.9 S1 to S6: S2 to S4 and S6 applied, S5 applied, S1 skipped with a reason (apply-progress).
- [x] 8.10 Gate: `pnpm quality`, `pnpm test:coverage`, `pnpm build`.

## Phase 9: re-verify remediation (commits: `fix:`, `fix:`, `test:`, `docs:`)

- [x] 9.1 C2. RED `wheel-prelude.test.ts`: a fake wheel whose tick lands after its call returned (lag 20 to 90 ms) left the element one tick past the goal after `lead` and `finish` (`[0, 1000]` against `[0, 900]`). GREEN in `wheel-prelude.ts`: the ticks end `WHEEL_SETTLE_RESERVE_MS` before the deadline; `settle` waits until the element reaches the position the ticks sent lead to (or stops changing when unknown), bounded by the deadline plus two reads; below `MOVE_FLOOR_MS + WHEEL_SETTLE_RESERVE_MS` the wheel is skipped; after a scroll that sent ticks `finish` waits `WHEEL_READBACK_MS`, reads the position back through the new isolated-world `positionOf` of `scroll-prelude.ts` and applies `scrollTo` again when it differs. Isolated-world helpers only.
- [x] 9.2 C3. RED `typing-prelude.test.ts` (virtual clock, a field that is not there) and `human-input-lead-bounds.test.ts` (a focused fill printed `::step` +543 ms late): GREEN: `clearField` computes the bound right before each call. Mutant C1m now dies in three tests.
- [x] 9.3 W8. The late-target tests also assert the action after the marker (list at 400, click registered, value typed), with a focused fill added.
- [x] 9.4 W9. The pointer compression check compares against the move count of a human-mode run with the same seed (every planned move is sent) instead of a second timed run.
- [x] 9.5 S7 to S9. Design decision 18 gives the marker rule as its reason; `withSession` takes `{ page, chain, lookupMs }` and the callback (two parameters); the flake and the right test name are recorded in apply-progress.
- [x] 9.6 Docs. Design decisions 11, 17, 19, open question 2 and the wheel constants; specs "Wheel scroll" (late tick scenario), "Recorded-mode budget" (late target scenario) and the script-generation scroll mapping; goldens regenerated.
- [x] 9.7 Gate: `pnpm quality` (three runs), `pnpm test:coverage`, `pnpm build`.

## Phase 10: re-verify round 2 remediation (commits: `fix:`, `fix:`, `fix:`, `test:`, `docs:`)

- [x] 10.1 C4. RED: `scroll-prelude.test.ts` (the read-back and the bounded scroll asked for a 7 ms lookup and got 100), `wheel-prelude-finish.test.ts` (a read-back of a vanished element took 10 040 ms against a 100 ms budget) and `human-input-vanishing-target.test.ts` (next marker at 3571 ms against 2500 ms). GREEN: `withSession`, `probeElement` and `positionOf` take `lookupMs` with no default; only the step's `scrollTo` keeps the strict timeout by name; the read-back passes `WHEEL_READBACK_LOOKUP_MS` (50 ms). Audit: every `withSession` and `positionOf` reachable from a lead or a finish now names its bound. C2j: a test that rethrows the failure of the replay from the read-back and one that swallows any other failure (mutant C2j now dies).
- [x] 10.2 W12 (owner decision, design 21). RED: unit tests for a vanished element after a reached position (the step counts as done within 100 ms) and the integration test in human mode (a 2 s failure). GREEN: the wheel probe keeps the position of the last scroll event (a detached element reads zero), `settle` answers where the element was last seen, and `finish` applies a bounded `scrollWithin` when the wheel reached the position. Triangulated: gone before the position was reached, stopped short, and no tick keep the strict failure.
- [x] 10.3 S10, S11, S13. RED: a settle that starts past the deadline and the margin must not poll; a compressed or natural recorded plan must send its last tick when each call costs `WHEEL_CALL_COST_MS`; a clamped list must not wait for the settle bound in human mode. GREEN: the allowance is capped at `LEAD_END_MARGIN_MS`; `fitWheel` and `wheelSpanMs` count the call of each tick; `WHEEL_STABLE_MS` ends a settle without a deadline. The stable stop is skipped in a recorded window, where the deadline is the bound. S12: three tests (reads twice inside the margin, not past it, and not beyond) kill C2e.
- [x] 10.4 W11. `generated-script-wheel-ticks.test.ts` replays the 600 ms #deep recording five times through the generated script (the fixture counts wheel events). Without the C2 fix (src of 1a6c47a in a scratch copy) it failed 8 of 8 loops; with it, 6 of 6 loops passed.
- [x] 10.5 W10 (optional). Not done: a single re-apply was always enough in 204 forced races and the bounded loop adds 30 to 40 ms per corrected scroll for a window that nothing measured; recorded in apply-progress.
- [x] 10.6 Docs. Design decisions 11, 20, 21 and constants; spec "Wheel scroll" (three scenarios and the requirement text); SECURITY.md; goldens regenerated with each prelude change.
- [x] 10.7 Gate: `pnpm quality` (twice), `pnpm test:coverage`, `pnpm build`.

## Phase 11: remediation round 4 (branch `fix/human-input-r4`, one commit per group)

- [x] 11.1 C5 (aeee1fc, 3eceafa). RED `wheel-prelude-deadline.test.ts` (virtual concurrent clock; the lead ended 150 ms past the deadline) and `generated-script-busy-wheel.test.ts` (a page that is busy on every wheel event; 22 of 30 markers late before the fix, at most +4 ms after). GREEN: the `timeout` port, `within`, `lastPollStart`, a per-lead outcome record. Decision 11.
- [x] 11.2 W13 and W14. The probe's scroll listener sits on the window or the target's shadow root in the capture phase and is removed on every path once armed. Mutant W12f (never removed) dies in four integration tests. The same-node limit is in decision 21.
- [x] 11.3 W15. The I-WT test allows the one key in flight at the abort and still requires a field shorter than the value. The product was right; the assertion was wrong.
- [x] 11.4 S14. The wheel-tick guard replays ten times; the miss probability of a 45% bug is 0.55^10, about 0.25% (test comment).
- [x] 11.5 S15. The strict re-apply goes through `scrollWithin`; a `positionOf` frame-host test kills mutant C4d.
- [x] 11.6 S16 and S17. Decision 11 states the real numbers (last tick dropped in about 9% of idle runs; the skip at 600 ms was a cause fixed by B3); a settle that restarts its stable window kills mutant S13c.
- [x] 11.7 B1 (3c8c87d). RED: a strict `fill` failure printed the typed value through the call log. GREEN: only the first line of a failure is printed. SECURITY.md paragraph updated.
- [x] 11.8 B2 (a9dd7f8). A line break is pressed as Shift+Enter (textarea and contenteditable verified in Chromium); CRLF and lone CR normalize to one key.
- [x] 11.9 B3, B4 and B5 (963c155, 29ef75f). A recorded wheel is compressed into a short window and every short scroll wheels; the glide fake honours its deadline; the goal is clamped to the scrollable range.
- [x] 11.10 B6 and B7 and B8 (fc67a91, 57087cd). The typing overhead stays out of the scaled rhythm; the closing read is bounded; a focused field arms its navigation wait right before the first key.
- [x] 11.11 A2-1 and A2-5 (8b4c6da, 907807c). The navigation arm is per page; `;name=value` path parameters are stripped on both sides of the replay comparison (prelude copy with a parity test against `origin-and-path.ts`).
- [x] 11.12 B9, B10 and B11 (f63b34a, 73632cf). Independent x and y draws (`PATH_DRAWS` 12); the kept pointer point is true after select, plain drag and a carry without motion; a late pointer lead measures nothing and opens no session.
- [x] 11.13 B12 and B13 and B14 (06c556e, 4295920). Probe release pinned for a throwing call; the dead fifth candidate and the `candidates`, `hasX` and `hasY` settings are gone (the distance is unknown when the probe arms, so the axes cannot be derived there; the probe keeps both); `renderInputPlan` asserts the page variable.
- [x] 11.14 B16 (fbe6261). The shared wait and rethrow live in the budget prelude; the dead locator guard is gone. Rejected in part: `stateOf` stays, the tests need it to observe the kept point.
- [x] 11.15 B15 (8a39e70). Option objects for every function with more than three parameters, named constants in the path geometry, and `prelude-limits.test.ts`; exceptions in decision 17. Goldens regenerated.
- [x] 11.16 Gate: `pnpm quality`, `pnpm test:coverage`, `pnpm build`.

## Phase 12: remediation round 5 (branch `fix/human-input-r5`, one commit per group)

- [x] 12.1 C6 (1d75b80). RED `human-input-plain-drag.test.ts`: the marker after a plain drag onto a removed drop zone was +743 ms late. GREEN: `rest` measures with `AFTER_ACTION_LOOKUP_MS` (50 ms). Design decision 22.
- [x] 12.2 C7. The Phase 11 table of apply-progress is reconstructed (honestly, see the note there) and Phase 12 is added.
- [x] 12.3 W16 (0e9acd8). RED: 10 of 30 clicks after a scroll over +100 ms (up to +104). GREEN: `makePlan` races every recorded lead against its offset and `perform` waits for the rest. Decision 19.
- [x] 12.4 B2-1 (412e6f5). RED: 0 of 8 compressed wheels sent a tick (the unit rig charged no protocol cost). GREEN: `WHEEL_APPROACH_READ_MS` is set aside and the rig charges `glideCostMs` (since change `ci-portability-fixes`: the visible area is read before the fit, and `WHEEL_APPROACH_PLAN_MS` and `WHEEL_APPROACH_LATE_MS` replace that constant).
- [x] 12.5 B2-2 (8a2a237). RED: the generated script had no `isPassive` for a user-opened tab. GREEN: such a step arms nothing.
- [x] 12.6 B2-4 and S9 and S10 (4fb4456). RED: 0 wheels in a right-to-left scroller. GREEN: the probe reports `min`, the goal clamp is signed, the plan starts from the position read at the start of the lead and `hasTicked` is set before `mouse.wheel`.
- [x] 12.7 B2-5 (8a2a237). RED: 4 failures. GREEN: `jsBoolean` refuses a non-boolean `checked`.
- [x] 12.8 B2-6 and S6 (8447520). RED: complexity 13 in `wheelOn`, 13 in `at`, 17 in `parseHandoff`. GREEN: the functions are split; `prelude-limits.test.ts` checks complexity, depth and callbacks on a plain and a certificate script, with an exact exemption list.
- [x] 12.9 B2-7 and S1 (docs). The spec privacy sentence is scoped; SECURITY.md listener wording.
- [x] 12.10 S2 and S3 (b5689e5, 0784ec4). RED: 5 failures. GREEN: DEBUG variables are blanked for every replay in any letter case.
- [x] 12.11 S4 and S7 (e7f8541). RED: Shift+Enter pressed in a single-line input. GREEN: it is pressed only in fields with lines. S7: the arm-before-clear order is pinned and the design agrees.
- [x] 12.12 S5. Guard test only; it passed already.
- [x] 12.13 S8 and S11 (94bc4cc). S11: deterministic delay and settle-window checks (0 of 6 failures under 14 busy loops).
- [x] 12.14 Flaky `human-input-wheel-typing.test.ts` (6938d07). The Shift+Enter test logged the menu `mouseenter` as `enter` (filtered now); the wheel test polls the settled list. Failure rate with a parallel `pnpm test`: 1 of 20 before, 0 of 20 after. The wheel flake was not reproduced (0 of 20 and 0 of 20 under 14 busy loops), so that change is defensive.
- [x] 12.15 Docs: decisions 2, 11, 13, 17, 19, 22 and the constants of design.md; spec; README.md; SECURITY.md.
- [x] 12.16 Gate: `pnpm quality`, `pnpm test:coverage`, `pnpm build`.

## Phase 13: remediation round 6 (branch `fix/human-input-r6`, one commit per group)

- [x] 13.1 C8 (07e663a). RED: in four unit tests (click, fill, scroll, drag), `perform` resolved after the replay failed during the rest of a cut lead. `human-input-leftover-failure.test.ts` printed `strict click after the failure`, and the page logged a down, an up and a click. GREEN: `makePlan` keeps the failure of the rest of the lead, and `perform` rethrows it before it arms or sends anything (`rethrowLeftover`). Decision 19.
- [x] 13.2 N1 (499b76b), found while checking C9. In a recorded fill the last key went down and never came up: Patchright waits out the hold inside the key call and skips the key up when the call times out. RED: the unit key-timeout test failed, and `human-input-recorded-typing.test.ts` was missing the last `keyup` in 5 of 5 runs. GREEN: the timeout of a key call is at least its hold plus `KEY_RELEASE_MS` (50 ms). Decision 24.
- [x] 13.3 C9 (a9923a1), owner decision. A field that is gone after the last key counts as a finished fill. RED: 3 unit tests (an `Error: not found`, a 30 s timeout and a wrong call order) and 4 of 4 runs of `human-input-self-submitting-field.test.ts` (`locator.fill: Timeout 3000ms exceeded`, in recorded and human mode, for a removed field and for a navigation). GREEN: per-lead `hasTypedAll` and a guarded `count()` before and after the read. An unguarded `count()` fails the new failure test. Decision 23, spec scenarios "Field that submits itself on its last key" and "Field gone before typing ended".
- [x] 13.4 S12 (fd0963b). RED: `wheel-probe-origin.test.ts` failed 6 of 12 tests (column-reverse, row-reverse, row-reverse plus rtl, column-reverse plus vertical-rl, an rtl body, a vertical-rl body). `human-input-wheel-origin.test.ts` sent 0 wheels in 3 of 3 layouts. GREEN: the page scroller reads the body style, and a flex reversal flips its axis. The same file adds the missing round-5 `vertical-rl` backing (W19).
- [x] 13.5 S18 (b69670a). RED: 2 failures, the message was "Expected checked to be a boolean". GREEN: the error now names the index of the event (`renderCheck`).
- [x] 13.6 S14 (6718dea). The busy-click test now caps an outlier at 250 ms and checks that no marker is early. The titles of the loosened tests say what they allow. The wheel-compressed title is left to the CI fixer (wheel test, out of scope).
- [x] 13.7 S16 (7866718). The settle test has an upper bound again (`SETTLE_CAP_MS - REQUEST_MS`). The 1500 ms poll in `human-input-wheel-typing.test.ts` is left to the CI fixer, with a justification in apply-progress.
- [x] 13.8 S15 (71382e5). The replay part of `create-app-services.test.ts` moved to `create-app-services-replay.test.ts`, with 48 tests before and 48 after. `wheel-prelude.test.ts` (827 lines) is left to the CI fixer.
- [x] 13.9 S19. Kept, with proof. None of the 64 `rt.at` calls in the goldens arms without a page, but the runtime default (`page: null`) still reaches `armedAllSeq`, and "arms every page for an action that names none" pins it.
- [x] 13.10 Docs: W17 adds the MODIFIED block "Only navigating actions arm the navigation log" with every scenario. W18 says that a cut lead runs past the offset, with scenarios for the rest of a cut lead and a failure during it. S13 (nine factories, by name) and S17 add the DEBUG and line-break scenarios. Decisions 19, 23 and 24, the mode table, the constants and README.md are updated.
- [x] 13.11 W19: apply-progress gets a Safety Net column in the Phase 12 table, a corrected 12.6 cell, the typing `lead` in the 12.8 RED cell and a Phase 13 table.
- [x] 13.12 Gate: left to CI on the owner's instruction. Only the touched test files ran locally, headless, with `BROWSER_RECORDER_SCRATCH_SWEPT=1`. Full gates run in CI by owner instruction; at 2da51f5 the macOS and Windows test jobs passed and Linux failed only on a wall-clock redaction test, replaced in 928f249; final confirmation on the archive head.

## Phase 14: remediation round 7 (branch `fix/human-input-r7`, one commit per group)

- [x] 14.1 W21 (owner autonomy, extends decision 23). A page or popup that closes after the last key counts as a done fill, like a removed field or a navigation. RED: a unit test where `count()` rejects with the closed-target error after every key went in. GREEN: the closed-page check is explicit (`page.isClosed()` or the closed-target error), not a blanket catch; any other failure stays a failure.
- [x] 14.2 S21. Decision 24 states the real overrun bound: key hold plus `KEY_RELEASE_MS`, about 140 ms with the longest holds.
- [x] 14.3 S22. `tests/unit/script-generation/input-prelude.test.ts` (802 lines) is split by concern; each file stays well under 800 lines.
- [x] 14.4 S23. The navigate variants of the self-submitting-field test assert the next step's timing.
- [x] 14.5 Docs and apply-progress: decision 23 (closed page), decision 24 (bound), Phase 14 table in apply-progress.md, spec scenario for a popup that closes itself.
