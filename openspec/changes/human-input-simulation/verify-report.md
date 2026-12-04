```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:5b74f756da84ab03ceb122983e9fd732a5941e874938442db4b3d85c1b0ae6e0
verdict: fail
blockers: 1
critical_findings: 1
requirements: 13/15
scenarios: 84/84
test_command: pnpm quality && pnpm test:coverage
test_exit_code: 0
test_output_hash: sha256:05ef573d4b4c19c8b791e181679225ebc13af016f4a612546289a2e98a1a1ea9
build_command: pnpm build
build_exit_code: 0
build_output_hash: sha256:d0adce0fcaca44b2bdd8c0f3b57eed849835e6b6205a3d7c02ee8e9c4bdbf392
```

## Verification Report

**Change**: human-input-simulation (re-verify, round 3, after the third remediation)
**Version**: delta specs human-input-simulation (10 requirements, 55 scenarios) and script-generation (5 modified requirements, 29 scenarios): 15 requirements, 84 scenarios, counted from `specs/*/spec.md` at 33aef01. The remediation added three "Wheel scroll" scenarios: "Element removed once the wheel reached the position", "Element gone before the position was reached" and "Read-back of a removed element".
**Mode**: Strict TDD (`openspec/config.yaml`: `strict_tdd: true`).
**Candidate**: branch `feat/certificate-vault` at 33aef01. Remediation commits: 4cdcceb (C4, C2j), 37b719d (W12), ce9bec0 (S10 to S13), ac79d00 (W11), 33aef01 (docs).
**Isolation**: the gates ran in the main worktree, which was clean before and after them. Every probe, stress run and mutant used scratch copies under `/private/tmp/claude-501/s/800133669248/scratchpad/hisv-reverify3/` (kept on disk):
- `head`, `head2`: `git archive 33aef01` plus `node_modules`, for the mutants (reverted with `git checkout` after each one) and the flake loop.
- `probe`: the same tree plus the probe tests, four probe-only fixtures built from the current `scroll-shadow.html` (`scroll-shadow-trace.html`, `scroll-shadow-busy.html`, `scroll-shadow-vanish.html`, `scroll-shadow-vanish-capture.html`), the round-2 busy fixture without a wheel listener, and the CDP call recorder in `tests/support/input-scenario.ts`.
- `r2code`: `git archive 2da6335`, for the busy-page A/B. `w11old`: 33aef01 with the four wheel preludes of 1a6c47a, for the power of the W11 guard.
- `tools/`: probes (`shadow-flake3`, `wheel-order3`, `vanish3`, `cdp3`, `listener3`, `timing3`, `busy-timing3`, `zz-guard`), runners, the catalogue (`catalogue3.mjs`) and the analysis scripts. Results: `*.jsonl`, `mutantsA.tsv`, `mutantsB.tsv` and `logs/`.
**Evidence revision**: sha256 of the 33aef01 commit id, both quality logs, the coverage and build logs, both mutant tables and the mutant baseline log, every probe result above and the flake logs. `test_output_hash` covers the first quality log plus the coverage log.
**Persistence**: the validator is still unavailable (gentle-ai 3.7.0 answers `unknown command "sdd-verify-validate"`). The report is persisted because the orchestrator asked for it explicitly, as in the previous runs. The envelope counts were checked by hand against the specs.

### Previous runs

- 1dd312a: FAIL, 1 CRITICAL (C1), 7 WARNING, 6 SUGGESTION.
- 1a6c47a: FAIL, 2 CRITICAL (C2, C3), 3 WARNING, 3 SUGGESTION.
- 2da6335: FAIL, 1 CRITICAL (C4, the read-back waited the strict element timeout), 4 WARNING (W7, W10 to W12), 4 SUGGESTION (S10 to S13).

| Finding | Status at 33aef01 |
|---|---|
| C1, C3 | Still fixed. All 15 C1 mutants and all 3 C3 mutants are killed. |
| C2 | Still fixed. 0 of 214 traced runs that ticked ended off by a tick; `finish` corrected 131 of 204 forced races with one re-apply, 0 misses. |
| C4 | Fixed. A scrolled element that the page removes no longer delays later steps: next markers +0 to +2 ms (round 2: +9.4 s). C2j and five of six C4 mutants are killed. |
| W1 to W6 | Still resolved: the eight M12 guard mutants are killed. |
| W7 | Accepted follow-up, carried over. |
| W10 | Accepted. This report agrees, with numbers (Focus 3). |
| W11 | Resolved, with less power than recorded: the guard catches the pre-fix wheel about 95% of the time, not 98.7% (S14). |
| W12 | Implemented as the owner decided for a page that removes the element from a bubble or target listener. A page that removes it from a capture-phase listener still gets the strict failure (W13). |
| S10 | Applied, but it bounds when the last settle poll starts, not when it ends. On a page with long tasks this is the new CRITICAL C5. |
| S11 | Applied. Idle drops fell from 77 of 77 to 6 of 65; the claim "no longer dropped" is too strong (S16). |
| S12 | Applied: C2e and the pre-S10 allowance (C2e2) are killed. |
| S13 | Applied and measured: a clamped target in human mode settles 176 to 189 ms after the last landing instead of 400 ms. |

### Completeness
| Metric | Value |
|--------|-------|
| Tasks total | 56 |
| Tasks complete | 56 |
| Tasks incomplete | 0 |

`tasks.md` has 56 checkboxes, all `[x]`: P0 to P7 (32), Phase 8 (10), Phase 9 (7) and Phase 10 (7). Phase 10 matches the code: 10.1 in 4cdcceb, 10.2 in 37b719d, 10.3 in ce9bec0, 10.4 in ac79d00, 10.5 is a recorded decision, 10.6 in 33aef01 (goldens in each fix commit), 10.7 confirmed by the gates below.

### Build & Tests Execution
**Build**: Passed. `pnpm build` exit 0.

**Tests**: Passed. `pnpm quality` exit 0 in both runs (21:35 and 21:36).
- typecheck (node, in-page, tests), `lint:strict`, `format:check` ("All matched files use Prettier code style!"), `deadcode` (knip) and `deps:check` ("no dependency violations found", twice) were clean.
- Vitest: 357 files passed, 2 skipped; 4073 tests passed, 7 skipped, in both runs. The 7 skips are the opt-in suites.

**Coverage**: `pnpm test:coverage` exit 0 (4073 passed): 98.15% statements, 94.83% branches, 98.37% functions, 98.99% lines.

**Flakes**: none in the three gate runs. One committed test is flaky outside them (W15):
- `human-input-wheel-typing.test.ts` > "a block while typing in recorded mode" > "aborts at once and types no key after it".
- It failed in the mutant baseline on the unmutated copy (`expected '9' to be '8'`), in 2 of 20 mutant runs that do not touch typing (C2c, C2e, under two parallel runners), and in 1 of 20 isolated runs on an idle machine (`expected '10' to be '9'`).
- In each failure, one key reached the field after the abort.

### Focus 1: C4 and the lookups of a lead and a finish

**Audit** of every lookup reachable from `lead` or `finish` (`wheel-prelude.ts`, `scroll-prelude.ts`):
- `lead` passes `boundedMs(PROBE_TIMEOUT_MS, deadline, now)` to `withSession`, which hands it to `framesOf` (every iframe host), and to `probeElement` through `armTarget`. `areaOf` and `glide` use the box and trial caps of decision 8.
- `finish` → `applyExact`. When the settle saw the recorded position, `scrollWithin(page, chain, position, readBackLookupMs)` is used (50 ms). Otherwise the plain `scrollTo`, which is the step's own strict action, as before the change.
- `finish` → `readBack` → `positionOf(page, chain, readBackLookupMs)` → `withSession` (frames) and `probeElement` (dispatch), both 50 ms.
- The only other strict call is the re-apply after a read-back that saw the element moved. It runs a few milliseconds after a lookup that found the element (S15).
- `withSession`, `probeElement` and `positionOf` have no default bound any more: `probe.lookupMs()` is called unconditionally, and the test loaders type the bound as required. No path can fall back to `elementTimeoutMs` by omission.

**The round-2 probe, re-run** (`#deep` removed by the page once it reaches 217; generated script, recorded):

| Run | Result |
|---|---|
| Scroll at 600 ms, 12 runs | Exit 0 in 12 of 12. 10 runs wheeled: the settle saw `[0, 217]`, the step counted as done (`applyExact` answered false), no read-back. 2 runs did not tick (plain `scrollTo`). `::step 3` at 1300 to 1302 ms, `::step 4` at 2100 to 2102 ms. Round 2: 10 662 to 10 675 ms and 10 701 to 10 703 ms. |
| Scroll at 1000 ms, 6 runs | Exit 0; next markers +0 to +2 ms. |
| Human mode, 6 runs | Exit 0; all counted as done after the wheel. |
| Read-back of a removed element (the list is removed only by the exact `scrollTo`) | Input rig, `held` case (the page refuses the last tick), 3 runs: next marker 2502 to 2503 ms, the click happened. Generated script, a run where the exact scroll reached 217 and the page removed `#deep`: the read-back answered `null` 59 ms after its 40 ms wait; next markers 1301 and 2102 ms. |

**Mutants** (C4 family):
- Killed:
  - C4a: the read-back with a 10 s lookup, the exact C4 bug.
  - C4b: a 500 ms read-back bound.
  - C4c: `positionOf` ignores the bound in its dispatch.
  - C4e: `scrollWithin` ignores the bound.
  - C4f: a reached position is finished by the strict `scrollTo`.
  - C4g: the step's own `scrollTo` loses its strict timeout.
  - Each dies in `wheel-prelude-finish.test.ts` or `scroll-prelude.test.ts`, and C4a, C4c, C4e, C4f and C4g also in `human-input-vanishing-target.test.ts`.
- **C2j is killed** by `wheel-prelude-finish.test.ts` > "rethrows the failure of the replay instead of swallowing it".
- **C4d survives**: `positionOf` passing the strict bound to its own `withSession`. That bound is used only for the iframe hosts of a chain, and no test reads back an element inside an iframe (S15).

C4 is fixed.

### Focus 2: W12 and the isolated-world scroll listener

**Both cases of the owner decision** (input rig, element timeout 2 s; list scrolled to 517 at 1500 ms, a click at 2500 ms; 3 runs each):

| Case | Recorded | Human |
|---|---|---|
| Removed once the wheel reached 517 (page listener on the list, bubble) | 3 of 3 done: no failure, the click happened, next marker 2501 ms | 3 of 3 done, the click happened |
| Removed on its first scroll, before 517 | 3 of 3 strict failure: `locator.dispatchEvent: Timeout 2000ms exceeded` | 3 of 3 the same |
| Removed at 517 by a page **capture** listener on `document` | 3 of 3 strict failure | 3 of 3 strict failure |
| Removed at 517 by a page capture listener on the list, registered at page load | 3 of 3 strict failure | 3 of 3 strict failure |

- In the generated script, with a capture listener on the shadow root that holds `#deep`, every run where the wheel reached 217 failed the same way. That was 2 recorded runs and 4 human runs, each with `::error 2 "locator.dispatchEvent: Timeout 10000ms exceeded` after about 10.9 s.
- The trace shows why. The settle answered `[0, 0]`, the reading of a detached element. The page's capture listener runs before the replay's listener and removes the element, so the replay's listener reads a detached element and stores `[0, 0]` as the last position.
- So the `[0, 0]` reading the apply ran into is fixed only when the page removes the element after the replay's listener has run. This is W13.
- The unit tests and the committed integration test cover the bubble case and the "gone before" case; both pass.

**Mutants** (W12 family): 7 of 8 are killed:
- W12a: never counts a reached position.
- W12b: every vanished element counts as done.
- W12c: the bounded exact scroll swallows the replay failure.
- W12d: a detached element reads zero.
- W12e: no listener.
- W12g: the listener in the bubble phase.
- W12h: the settle's answer is ignored.

**W12f survives**: a release that never removes the listener. No test checks that the listener is removed; see W14.

**Security review of the listener** (`armWheelProbe` → `watchScrolls`, `releaseWheelProbe`):
- **No page-world code, no Runtime or Console.** CDP trace (`cdp3.test.ts`), 4 runs: recorded and human, each with three scrolls (list, shadow list, page) or with the W12 path (a list removed at its goal).
  - No `Runtime.enable` or `Console.enable` was sent.
  - The only methods were `Page.getFrameTree`, `Page.createIsolatedWorld`, `Runtime.callFunctionOn` and `Page.getLayoutMetrics`.
  - Every `Runtime.callFunctionOn` (36 and 23 per run) ran in an isolated world the runtime had just created: 0 calls outside them.
  - `armWheelProbe` and `releaseWheelProbe` were called in pairs (3/3, 2/2).
  - In the 230 shadow-tree runs, the fixture's main-world spy saw 0 page API calls, no new global and no own property on `#deep`.
- **Not visible to the page, no observable change in event order.**
  - `listener3.test.ts`: the page registered its own `scroll` listeners (document capture, list capture, list bubble) and logged every scroll event of a wheel step, in both modes.
  - All 6 events reached the page's listeners in the natural order (`docCapture:1 > targetCapture:2 > targetBubble:2`).
  - 0 events had `defaultPrevented` or `cancelBubble` set.
  - No new symbol appeared on `window`, and the list had no own property or symbol.
  - The listener only reads `scrollLeft` and `scrollTop` and stores them under the isolated world's own `window` symbol. It calls neither `stopPropagation` nor `preventDefault`, and scroll events cannot be cancelled.
- **Removal: not in every path (W14).**
  - An instrumented copy counts the listener's calls; after the step, the page scrolls the element three more times.
  - For `#list` the count stayed at 3: the listener was removed.
  - For `#wheelless` (`overflow: hidden`) and `#covered` (under an overlay) the count went from 1 to 4 in both modes: the listener stayed on the element for the life of the document.
  - Cause: `inSession` returns at `probe.state.fractions.length === 0` before the `try`/`finally` that releases the probe. The probe has already accepted the target, which attached the listener.
  - The same path is taken by any target that has no clear wheel point, for example a box outside the viewport.
  - The listener stores only a position and stays invisible to the page, so this is a hygiene gap, not an exposure. It is still not removed or bounded, as the review requires.
- **SECURITY.md** is accurate about the isolation: "the scroll listener it keeps on the scrolled element also lives in the isolated world and stores only a position". It does not say that the listener is removed after the step, which is true only once W14 is fixed.

### Focus 3: C2 under idle conditions, W11 and W10

**Traced probe** (`shadow-flake3.test.ts`). The `#deep` recording replayed through the real generated script with a traced runtime; a page listener records when each scroll lands. Where `#deep` ends is read at two report clicks, 700 and 1500 ms after the scroll step. Sequential, idle unless noted.

| Recording | Runs | Ticked | Off by a tick | Last tick dropped | Settle saw the expected position | Read-back moved, re-applied | Scroll marker vs offset |
|---|---|---|---|---|---|---|---|
| `#deep` 217 at 600 ms | 80 | 65 | 0 | 6 | 65 of 65 | 0 | +0 to +3 ms |
| `#deep` 517 at 1000 ms | 40 | 40 | 0 | 0 | 40 of 40 | 0 | +0 to +2 ms |
| `#deep` 217, human mode | 30 | 30 | 0 | 0 | 30 of 30 | 0 | (human) |
| busy page, 60 ms task every 80 ms, 1000 ms | 40 | 39 | 0 | 22 | 39 of 39 | 0 | +1 to +47 ms |
| busy page, 150 ms task every 200 ms, 1000 ms | 40 | 40 | 0 | 28 | 40 of 40 | 0 | **+0 to +171 ms, 25 of 40 over +100 ms (C5)** |
| `#deep` 217 at 200 ms | 20 | 0 | 0 | 0 | n/a | n/a | +0 to +2 ms |

- 135 idle runs ticked (105 recorded, 30 human) and 214 in total; none ended off by a tick at either report.
- The settle never reached its limit in a ticking run. No read-back saw a moved element.
- The read-back answered `null` for an element that was there in 3 of the 40 runs on the 150 ms busy page, because its 50 ms lookup timed out. No tick was late in those runs.
- Main world: 0 page API calls, no new global and no own property on `#deep` in all 250 runs.
- Landing lag of the last tick after its call returned: max 19 ms idle, 74 ms with 60 ms tasks, 34 ms with 150 ms tasks.
- From the last landing to the read-back: at least 143 ms idle, 150 ms and 168 ms busy.

**Browser-level check** (`wheel-order3.test.ts`, the round-2 probe unchanged). Raw ticks over `#deep`, then after 0, 5 or 10 ms the bare `scrollTo` or the runtime's `finish`, forced to read back:
- The bare `scrollTo` ended off by a tick in 36 of 90 races (unthrottled 8/30, CPU 4x 9/30, 60 ms tasks 19/30).
- `finish` ended off in **0 of 204** races. That covers unthrottled, CPU 4x and 6x, three ticks back to back, and the 60 ms and 150 ms task pages.
- In 131 of the 204 races the read-back saw the element moved and one re-apply corrected it. The read-back never answered `null` here.
- `finish` takes 52 to 94 ms idle, up to 168 ms with 60 ms tasks and 165 to 203 ms with 150 ms tasks, all after the marker.

**The browser-level `finish` check holds.**

**Is the W11 guard meaningful?** `generated-script-wheel-ticks.test.ts` replays the 600 ms recording five times. A per-replay copy of it was run (`zz-guard.test.ts`):

| Wheel preludes | Replays | Ended at `[0, 317]` | Wheeled |
|---|---|---|---|
| 1a6c47a, before the C2 fix | 40 | 16 (40%) | 35 |
| 33aef01 | 30 | 0 | 23 |

- With 16 of 40 here and 20 of 40 in the round-2 control (36 of 80 pooled, p = 0.45), five replays all pass with the pre-fix wheel with probability 0.55^5 ≈ 5%. From this sample alone it is 0.6^5 ≈ 7.8%. The 1.3% estimate in `apply-progress.md` is too optimistic.
- The guard is meaningful: it fails about 95% of the time against the pre-fix wheel and never with the fix (0 of 30 replays, and it passed in all three gate runs).
- It killed none of the 18 current mutants it ran against. Every one of them dies in the virtual-clock unit tests, so this is acceptable for a regression guard.
- Raising it is cheap: 10 replays cost about 11 s more and bring the miss to about 0.25%. Three scroll steps per replay do the same for less (S14).

**W10 (no bounded read-back loop): agree.**
- A loop would re-read only after a re-apply. In the real flow no read-back saw a moved element (0 of 214), and the settle saw the expected position in 214 of 214 ticking runs.
- In 204 forced races, one re-apply was always enough (131 corrections).
- The last landing came at least 143 ms before the read-back idle and 168 ms on the 150 ms task page.
- The residual that remains is a different one, which a loop would not close. On a heavily loaded page the read-back's 50 ms lookup can time out with the element present (3 of 40 runs). A tick that landed late in such a run would stay uncorrected. Nothing measured combined the two.

### Focus 4: S10 to S13, measured

- **S11** (`WHEEL_CALL_COST_MS` 15).
  - Measured `mouse.wheel` calls (189, idle): p50 15, p90 56, max 65 ms. This agrees with the apply's 15/54.
  - Last tick dropped: 6 of 65 idle runs at 600 ms (round 2: 77 of 77), 0 of 40 at 1000 ms, 0 of 30 human, 22 of 39 with 60 ms tasks and 28 of 40 with 150 ms tasks. Budgeting the median does not cover the slow call of a burst (about 56 to 65 ms).
  - Two side effects:
    - At 600 ms, 15 of 80 runs no longer wheel at all (round 2: 3 of 80). The approach deadline is computed from the natural span, which is now longer, and a glide with no room skips the wheel.
    - On the 150 ms task page the wheel now runs in 40 of 40 runs (2da6335: 6 of 40 in round 2, 6 of 20 in the A/B below), which exposes C5.
  - The result is exact either way (S16).
- **S10** (allowance capped at `LEAD_END_MARGIN_MS`).
  - Idle: the settle ended 38 to 173 ms before the deadline.
  - Clamped target, recorded: 8 to 32 ms after the deadline (the limit plus one poll), marker +0 to +10 ms.
  - Busy: up to +71 ms after the deadline with 60 ms tasks and up to +195 ms with 150 ms tasks.
  - The cap bounds the moment the last poll may start. A poll that starts just before `deadline + LEAD_END_MARGIN_MS` sleeps 30 ms and then reads, and that read waits for any long task. See C5.
- **S12**: C2e (no allowance) is killed by "still reads twice when the last tick returned just past the deadline, inside the margin". C2e2 (the pre-S10 allowance) is killed by two tests. The fix of C5 has to change the first of these tests.
- **S13** (`WHEEL_STABLE_MS` 150, human mode only).
  - Clamped target (goal 900, max 820), 5 human runs: each settle stopped as "stable", 176 to 189 ms after the last landing, against the 400 ms bound.
  - 5 recorded runs: no stable stop. The settle ran to its limit and the marker came +0 to +10 ms late, so a slow tick keeps the whole window.
  - S13a and S13b are killed. S13c (the stable window never restarts) survives (S17).

### Focus 5: regressions

**Mutants**: 64 on `head` and `head2`, after a baseline of the same suites (45 files, 715 tests; 714 passed, the one failure is the W15 flake). **61 killed, 3 survived** (C4d, W12f, S13c). Golden failures do not count as kills, as before.

| Group | Mutants | Result |
|---|---|---|
| C1 (lead lookups bounded and raced) | C1a to C1o (15; C1b, C1e now pass a 10 s bound instead of omitting it) | All killed. |
| C3 | C3a, C3b, C3c | All killed. |
| f07d71e | F1, F2, F3 | All killed. |
| W1 guards | M12a-f, M12h, M12j | All killed. M12h (the lead does not wait for the document check) dies in `block-detection.test.ts`. |
| C2 | C2a to C2m, C2e2 (15) | All killed, by the unit tests. The browser guard (`generated-script-wheel-ticks.test.ts`) passed with all of them. |
| C4 | C4a to C4g | 6 killed; C4d survived (S15). |
| W12 | W12a to W12h | 7 killed; W12f survived (W14). |
| S11, S13 | S11a-c, S13a-c | 5 killed; S13c survived (S17). |

**Timing in recorded mode** (`timing3.test.ts`, 5 runs, idle):
- Click, fill, click, fill, drag, click: every marker +0 to +7 ms (30 markers).
- Three scrolls and a click: +1 to +2 ms (20 markers), every position exact.

**Busy pages** (`busy-timing3.test.ts`, input rig):
- Pointer kinds stayed at +0 to +10 ms under 150/200, 60/80 and 200/1000 ms task loads (75 markers).
- The wheel steps reached +69 ms at worst there. The generated-script page with an iframe reached +171 ms (C5).

**Block abort of replay-run-log**:
- `block-detection.test.ts` passed in all gate runs and M12h dies there.
- The I-WT block tests abort within their 200 ms bound in every run seen.
- The "types no key after it" check is flaky (W15). This is not a regression of this round: the typing code has not changed since 636d7ff.

### Focus 6: gates

`pnpm quality` exit 0 twice, `pnpm test:coverage` exit 0 and `pnpm build` exit 0, each with no flake. The worktree was clean afterwards. The one flake seen outside the gates is W15.

### New finding: a wheel lead holds the marker past the tolerance on a page with long tasks (C5)

**What happens.**
- In recorded mode, the end of a wheel lead makes calls into the page's renderer that no deadline bounds: the last `mouse.wheel`, the settle reads (`readWheelPosition`), `releaseWheelProbe` and the session detach.
- On a page whose main thread runs long tasks, each of these waits for the task in progress.
- The S10 cap still lets the settle start a poll at up to `deadline + LEAD_END_MARGIN_MS`. That poll sleeps 30 ms and reads, and the read waits for the next long task.

**Evidence.** Generated script, `#deep` 217 at 1000 ms on the shadow-tree page with a 150 ms task every 200 ms:

| Tree | Fixture | Runs | Scroll marker over +100 ms | Worst |
|---|---|---|---|---|
| 33aef01, traced | with the fixture's document wheel listener | 40 | 25 | +171 ms |
| 33aef01 | with the wheel listener | 20 | 7 | +171 ms |
| 33aef01 | round-2 fixture, no wheel listener | 20 | 11 | +170 ms |
| 2da6335 (round 2 matrix) | no wheel listener | 40 | 0 | +2 ms |
| 2da6335 | with the wheel listener | 20 | 1 | +169 ms |
| 2da6335 | no wheel listener | 19 | 0 | +2 ms |

- 43 of 80 runs at 33aef01 against 1 of 79 at 2da6335. The fixture's wheel listener is not the cause: 11 of 20 runs are late without it.
- In the 25 late traced runs:
  - 22 times the last wheel call returned 2 to 16 ms past the deadline (it waited for a long task). The settle then still started one poll inside the margin, and its read waited for the next task: the settle ended 184 to 195 ms past the deadline.
  - 3 times the settle ended in time, but releasing the probe or detaching the session waited about 150 ms.
- The next markers were not affected beyond what round 2 measured (`::step 3` up to +89 ms in both rounds, from the page itself).
- With 60 ms tasks the worst marker was +47 ms. On the input rig page the worst wheel marker was +69 ms. Pointer leads stayed within +10 ms.

**Why this round.**
- S11 starts the ticks earlier and ends the approach sooner, so on this page the wheel now runs in every replay (2da6335 skipped it in most). Its last calls meet the long tasks.
- S10 keeps one poll after the deadline.
- The traced settle ended at most 12 ms past the deadline in round 2, and at up to +195 ms now.

**Why it matters.**
- It breaks "Recorded-mode budget": "Typing and wheel scrolling MUST end at their own step's offset" and "The ±100 ms tolerance MUST hold".
- It also breaks script-generation "Absolute-offset scheduling": "Human-input simulation MUST NOT delay any step past its offset".
- Without the wheel the same page keeps the marker at +0 to +2 ms, so the delay comes from the simulation.
- Same standard as C3 and C4: a measured marker violation with a simple fix. Here the trigger is a page with long main-thread tasks at the end of a wheel window, about half of the replays on the stress page.

**Smallest fix direction.**
1. In a recorded window, the settle starts no poll that can end past the deadline. `settleLimit` returns `Math.min(now() + WHEEL_SETTLE_MAX_MS, deadline)` when there is a deadline, and the loop polls only while `now() + WHEEL_POLL_MS < limit`. A tick that lands later is the read-back's job: one re-apply was always enough (W10 numbers).
   - The S12 test "still reads twice when the last tick returned just past the deadline, inside the margin" becomes "reads once and leaves a late tick to the read-back".
   - Design decision 11 should drop "with room for two reads when a tick ran late, never more than `LEAD_END_MARGIN_MS` past the deadline".
2. In a recorded window, do not let `releaseWheelProbe` and the session detach hold the marker. Race them against `deadline + LEAD_END_MARGIN_MS` and let them finish in the background with their errors swallowed (the replay failure still wins through `guard`).
3. Optional and more general: race every recorded lead in `at()` against `deadline + LEAD_END_MARGIN_MS`, and have `perform` await what is left of the lead before it acts. That bounds pointer and typing leads the same way.

**RED test ideas.**
- Unit, `wheel-rig.ts`: add `readCostMs` (each `readWheelPosition` advances the virtual clock) and `releaseCostMs`.
  - The last tick returns 5 ms past the deadline and each read costs 150 ms. Expect `lead` to end no later than `deadline + LEAD_END_MARGIN_MS`. Today it ends about 185 ms past the deadline.
  - The release costs 150 ms. Expect the same bound. Today it ends about 150 ms late.
- Integration: a generated-script recorded scroll of `#deep` at 1000 ms on a `scroll-shadow.html` variant with a 150 ms task every 200 ms, 10 replays, every scroll marker no later than its offset + 100 ms. Today about 54% of replays break it, so ten pass by chance with probability about 0.46^10 ≈ 0.04%.

### Spec Compliance Matrix

Abbreviations:
- `I-PTR`: `tests/integration/script-generation/human-input-pointer.test.ts`
- `I-WT`: `.../human-input-wheel-typing.test.ts`
- `I-LB`: `.../human-input-lead-bounds.test.ts`
- `I-STR`: `.../human-input-strictness.test.ts`
- `I-VAN`: `.../human-input-vanishing-target.test.ts`
- `I-TICK`: `.../generated-script-wheel-ticks.test.ts`
- `I-PIN`: `.../input-protocol-pins.test.ts`
- `I-PROBE`: `.../wheel-probe.test.ts`
- `I-GEN`: `.../generated-script.test.ts`
- `U-*`: `tests/unit/script-generation/*.test.ts`; `U-wheel-finish` is `wheel-prelude-finish.test.ts`

Every test named below passed in both `pnpm quality` runs and in `pnpm test:coverage`.

#### human-input-simulation (55 scenarios)

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Pointer approach | Click is preceded by a curved path | `U-pointer-path-prelude > is curved…`, `I-PTR > moves along a curve…` | COMPLIANT |
| Pointer approach | Dblclick, hover and check | `I-PTR > hovers the menu…and a dblclick lands too`, `I-PTR > checks a box…`, `U-input-prelude` | COMPLIANT |
| Pointer approach | Drag approaches and carries | `I-PTR > holds the button while the drag carries…`, `> drops an element on an HTML5 drop zone`, `U-input-prelude > approaches the source…` | COMPLIANT |
| Pointer approach | Select-option approach only | `I-PTR > checks a box and picks an option without a button event` | COMPLIANT |
| Pointer approach | Short move uses a short path | `U-pointer-path-prelude > gets more steps for a longer distance…` | COMPLIANT |
| Pointer approach | Inner point | `U-pointer-path-prelude > is strictly inside the box…`, `> is not the centre by default…` | COMPLIANT |
| Per-page pointer position | Second step starts where the first ended | `I-PTR > starts the second approach where the first one ended`, `U-pointer-prelude` | COMPLIANT |
| Per-page pointer position | First move | `U-pointer-path-prelude > starts from the given point and from a visible random one…` | COMPLIANT |
| Per-page pointer position | Pages are independent | `U-pointer-prelude > does not carry over to a new page…` | COMPLIANT |
| Per-page pointer position | Viewport size is null | `I-PIN > reads the visible area with viewport null…` | COMPLIANT |
| Per-page pointer position | Metrics unreadable | `U-pointer-prelude > does not move when the layout metrics cannot be read…` | COMPLIANT |
| Targets inside iframes | Click inside an iframe | `I-PTR > clicks inside an iframe where the approach ended` | COMPLIANT |
| Targets inside iframes | Frame and main frame share the pointer | `U-pointer-prelude > is shared by two locators of one page…` | COMPLIANT |
| Moving or covered targets | Target moved during the approach | `U-pointer-prelude > gives no position when the point is outside the fresh box…`, `U-input-prelude` | COMPLIANT |
| Moving or covered targets | Target still in place | `U-pointer-prelude > does a trial at the position inside the fresh box…`, `I-PTR` iframe test | COMPLIANT |
| Moving or covered targets | Covered target keeps strict failure | `I-STR > fails a click on a covered target with the strict timeout…` | COMPLIANT |
| Moving or covered targets | Unmeasurable target | `U-pointer-prelude > does not move when the box cannot be measured`, `I-GEN > keeps a click on a missing element strict…` | COMPLIANT |
| Moving or covered targets | Motion error is swallowed | `U-pointer-prelude > answers with no position when a move throws…`, `U-input-prelude` | COMPLIANT |
| Wheel scroll | Wheel reaches the position | `I-WT > scrolls an inner list exactly…`, `I-WT > ends exactly on every goal of recorded scrolls that wheel in a short window`, `I-TICK`; probes: 214 ticking runs exact | COMPLIANT |
| Wheel scroll | Non-wheel box finished by scrollTo | `I-WT > scrolls a box that takes no wheel…`, `U-wheel-prelude > stops after a few bursts that make no progress…` | COMPLIANT (the listener stays attached: W14) |
| Wheel scroll | No overshoot into outer scroller | `I-STR > wheels a list to its very end without scrolling the page behind it` | COMPLIANT |
| Wheel scroll | Late tick | `U-wheel-prelude > a tick that lands after its call returned` (several lags, a dropped tick, human mode, read-back), `I-TICK` | COMPLIANT |
| Wheel scroll | Bounded wait | `U-wheel-prelude > stops at its bound while the position keeps changing`, `> the settle of a window that is already over` (3 tests) | COMPLIANT |
| Wheel scroll | Element removed once the wheel reached the position | `U-wheel-finish > an element that went away once the wheel brought it to its position` (4 tests), `I-VAN > removed once the wheel brought it to the position` (human and recorded), `I-PROBE > for an element the page removes in response to the scroll` | COMPLIANT for a page listener in the bubble or target phase; a capture-phase listener still fails strictly (W13) |
| Wheel scroll | Element gone before the position was reached | `U-wheel-finish > an element that is gone before…` (3 tests), `I-VAN > removed before the wheel reached the position > keeps the strict failure…` | COMPLIANT |
| Wheel scroll | Read-back of a removed element | `U-wheel-finish > the read-back after a wheel` (4 tests), `I-VAN > removed after the exact scrollTo` (2 tests) | COMPLIANT |
| Wheel scroll | Shadow root target | `I-WT > scrolls a list inside a shadow root exactly`, `I-GEN > inside shadow trees`, `I-TICK` | COMPLIANT |
| Key-by-key typing | One key event per character | `I-WT > types one key down and up per character…` | COMPLIANT |
| Key-by-key typing | Exact value with special characters | `I-WT > ends a multi-line value with quotes and a euro sign exactly`, `U-script-prelude-fill` | COMPLIANT |
| Key-by-key typing | Pauses after punctuation | `U-typing-rhythm-prelude > pauses longer after a space…`, `> pauses even longer after punctuation…` | COMPLIANT |
| Key-by-key typing | Click into the field first | `I-WT > clicks into a field that has no focus before typing` | COMPLIANT |
| Key-by-key typing | Skip the click after a click on the same target | `I-WT > skips the click into a field that a click just focused`, `U-input-context` | COMPLIANT |
| Key-by-key typing | Skip the click after Tab | `U-input-context > is true right after a Tab press`, `U-generate-script`, `U-typing-prelude` | COMPLIANT |
| Key-by-key typing | Fill fallback | `U-typing-prelude > fills with the value when the typed text differs`, `> recovers a field that dropped keys…` | COMPLIANT |
| Key-by-key typing | Password privacy | `I-STR > a typed secret > is in no evidence file…`, `> is in no output when typing it fails…`, `I-WT > prints a typed secret nowhere`, `U-script-prelude-fill` | COMPLIANT |
| Recorded-mode budget | Step stays on its offset | `I-PTR > lands each recorded step on its offset within the tolerance` | COMPLIANT on an idle page (the requirement is broken by C5 under long tasks) |
| Recorded-mode budget | Late target | `I-LB > a late scroll / click / fill / focusedFill target > keeps the step marker on its offset…`, `U-typing-prelude` clear-bound tests | COMPLIANT |
| Recorded-mode budget | Failure during a lead | `I-LB > … aborts the step at once…`, `I-WT > a block while typing in recorded mode…`, `U-*-prelude-failure`, `U-script-prelude-input > … blames the step it came from` | COMPLIANT (the I-WT check is flaky: W15) |
| Recorded-mode budget | Compression of a pointer approach | `U-pointer-prelude > skips the moves it is already late for…`, `I-PTR > compresses an approach…` | COMPLIANT |
| Recorded-mode budget | Compression | `U-typing-prelude > compresses the rhythm…`, `U-wheel-prelude > compresses the ticks into a short window…`, `U-wheel-plan-prelude` call-cost fits | COMPLIANT |
| Recorded-mode budget | Fallback to the instant action | `U-typing-prelude > types nothing, clicks nothing…`, `U-script-prelude-fill` | COMPLIANT |
| Recorded-mode budget | Pointer fallback | `I-PTR > runs an instant action when the gap is too short for any motion` | COMPLIANT |
| Recorded-mode budget | Drag carry bounded by the next step | `U-input-prelude > bounds the carry by the next step…`, `> releases the button when the drop cannot be reached…` | COMPLIANT |
| Recorded-mode budget | Already late step | `I-PTR` instant-action test, `U-pointer-prelude > moves nothing when the deadline leaves no room…`, `U-wheel-prelude > looks up nothing when the window is below the floor…` | COMPLIANT |
| Human mode adds natural duration | Natural duration | `U-input-prelude > runs the lead in perform without a deadline in human mode…`, `U-pointer-prelude` | COMPLIANT |
| Human mode adds natural duration | Inter-step delay unchanged | `U-timing-prelude > keeps the seed-7 inter-step waits byte-identical…` | COMPLIANT |
| Determinism under seed | Same seed, same input | `I-PTR > gives the same pointer path twice for a seed…`, `U-typing-rhythm-prelude` | COMPLIANT |
| Determinism under seed | Different seed | `I-PTR` (same test, seed 8 differs) | COMPLIANT |
| Determinism under seed | Inter-step delays preserved | `U-timing-prelude` characterization | COMPLIANT |
| Determinism under seed | No seed | `U-timing-prelude` readSeed cases | COMPLIANT |
| No page-world code and no new dependency | No page code | `I-PTR > never enables Runtime or Console on the sessions it opens`, `I-PIN`, `I-GEN > inside shadow trees > runs nothing in the main world…`; the CDP and listener probes | COMPLIANT |
| No page-world code and no new dependency | Imports unchanged | `U-generate-script > imports only patchright and node builtins in %s`; `package.json` and the lockfile unchanged | COMPLIANT |
| No page-world code and no new dependency | Markers unchanged | `I-WT > keeps the markers the replay reads…` | COMPLIANT |
| No page-world code and no new dependency | Failure evidence unchanged | `block-detection > stops when a popup lands on a block page…`, `I-STR > a typed secret > is in no evidence file…` | COMPLIANT |
| No page-world code and no new dependency | Deterministic output | `U-render-input > is the same when run twice…`, golden byte tests | COMPLIANT |

#### script-generation (29 scenarios)

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Absolute-offset scheduling | Offset wait | `I-GEN > absorbs a slow step instead of shifting the steps after it` | COMPLIANT |
| Absolute-offset scheduling | Late step | `I-GEN` late-step cases | COMPLIANT |
| Absolute-offset scheduling | Pointer motion does not delay the step | `I-PTR > lands each recorded step on its offset…`, `I-LB` | COMPLIANT (the requirement is broken by C5 for a wheel under long tasks) |
| Event-to-code mapping | Multi-tab | `U-generate-script` multi-tab golden and page2 cases | COMPLIANT |
| Event-to-code mapping | Unknown event type | `U-generate-script` unsupported type | COMPLIANT |
| Event-to-code mapping | Scroll inside a shadow root | `I-GEN > inside shadow trees`, `I-TICK`, e2e `record-replay-roundtrip > replays scrolls inside shadow roots…` | COMPLIANT |
| Event-to-code mapping | Same-URL reload awaited | `I-GEN` navigation cases | COMPLIANT |
| Event-to-code mapping | Cross-URL navigation awaited | `I-GEN` | COMPLIANT |
| Event-to-code mapping | Earlier navigation never satisfies | `I-GEN`, `U-settle-prelude` | COMPLIANT |
| Event-to-code mapping | Navigation armed before the action | `I-GEN`, `U-settle-prelude` | COMPLIANT |
| Event-to-code mapping | Missing navigation | `I-GEN`, `U-settle-prelude` | COMPLIANT |
| Event-to-code mapping | Click navigation still armed with motion | `U-settle-prelude > arms an input step only when its action runs, after the approach` | COMPLIANT |
| Event-to-code mapping | Passive plans never arm | `U-settle-prelude > never arms a passive input step` | COMPLIANT |
| Event-to-code mapping | Click-into-field decided at generation | `U-generate-script > marks a fill after a click on the same field as already focused`, `U-render-input` | COMPLIANT |
| Timing environment contract | Unknown mode | `U-timing-prelude`, `U-script-prelude` (`banana`) | COMPLIANT |
| Timing environment contract | Seed feeds both streams | `U-timing-prelude > gives the same values for the same seed…`, `I-PTR` seed test | COMPLIANT |
| Human timing mode | Range respected | `U-script-prelude` / `I-GEN` human cases | COMPLIANT |
| Human timing mode | First step | same | COMPLIANT |
| Human timing mode | Typed fill | `I-WT > ends a multi-line value…` (human) | COMPLIANT |
| Human timing mode | Sensitive value | `U-script-prelude-fill > prints a sensitive value nowhere` | COMPLIANT |
| Human timing mode | Seeded determinism | `U-timing-prelude > computes the same sequence for the same seed…` | COMPLIANT |
| Human timing mode | Rhythm replaces the uniform delay | `U-typing-rhythm-prelude > is skewed…`, `> pauses longer after a space…` | COMPLIANT |
| Best-effort hover | Hover obscured by a modal | `I-GEN > skips a hover that a modal covers…` | COMPLIANT |
| Best-effort hover | Hover target missing | `I-GEN > warns and continues when the hover target does not exist` | COMPLIANT |
| Best-effort hover | Hover that works | `I-PTR > hovers the menu through real mouse moves…` | COMPLIANT |
| Best-effort hover | CSS menu hover still performed | `I-GEN > still performs the hover of a CSS menu without a warning` | COMPLIANT |
| Best-effort hover | Skipped hover as last step | `I-GEN > warns about a skipped hover that is the last step, then finishes` | COMPLIANT |
| Best-effort hover | Click strictness unchanged | `I-GEN > keeps a click on a missing element strict after a skipped hover` | COMPLIANT |
| Best-effort hover | Hover moves first | `I-PTR > hovers the menu through real mouse moves…` | COMPLIANT |

**Compliance summary**: 84/84 scenarios have a covering test that passed. 13/15 requirements are complete:
- "Recorded-mode budget" is broken by C5. Its MUSTs on the wheel's end and the ±100 ms tolerance fail on a page with long tasks; the scenarios run on idle pages.
- script-generation "Absolute-offset scheduling" is broken the same way.

### Correctness (Static Evidence)
| Requirement | Status | Notes |
|---|---|---|
| Pointer approach, Per-page pointer position, Targets inside iframes, Moving or covered targets | Implemented | Unchanged this round. |
| Wheel scroll | Implemented, with warnings | Read-back bounded at 50 ms; W12 done-on-removal; per-call cost in the fit; stable stop in human mode. The W12 decision misses capture-phase page listeners (W13); the scroll listener is not removed when the target has no clear wheel point (W14). |
| Key-by-key typing | Implemented | One in-flight key can land after an abort (W15). |
| Recorded-mode budget | Broken under long tasks | The end of a wheel lead (last tick, settle poll inside the margin, release, detach) is not bounded by the deadline (C5). Every lookup is bounded and raced. |
| Human mode adds natural duration, Determinism under seed | Implemented | |
| No page-world code and no new dependency | Implemented | The new listener lives in the isolated world; no new protocol domain and no new dependency. |
| Absolute-offset scheduling (delta) | Broken under long tasks | Same as C5. |
| Event-to-code mapping, Timing environment contract, Human timing mode, Best-effort hover (delta) | Implemented | |

### Coherence (Design)
| Decision | Followed? | Notes |
|---|---|---|
| 3 Failure signal | Yes | Every lead raced (M12 kills); the read-back and `applyExact` rethrow only the replay failure (C2j, W12c killed). |
| 11 Wheel run | Partly | Reserve, settle, read-back, call cost and stable stop as written. "Never more than `LEAD_END_MARGIN_MS` past the deadline" holds for the start of the last poll only; with long tasks the settle ends up to +195 ms (C5). |
| 17 Layout and lint limits by convention | Partly | The new functions are short (`settle` 15 lines, `applyExact` 13, `finish` 11, `settleLimit` 6). `armWheelProbe` grew to 80 lines with its nested helpers. `sendTicks` and `wheelOn` still take five parameters (W7). |
| 19 Lead lookups | Yes | Every lookup names its bound; the floor includes the reserve. |
| 20 Read-back lookup | Yes | No default bound anywhere; the step's `scrollTo` is the only strict lookup, by name. |
| 21 Element removed by the scroll | Partly | Implemented as decided, but its premise "a capture listener on the target, which runs before the page's own" is true only for page listeners in the bubble phase or registered later. Page capture listeners on an ancestor, or on the target registered first, run before it (W13). |

### Security
- The read-back and the new listener run only in isolated worlds. The CDP trace saw no `Runtime` or `Console` domain enabled and 0 `Runtime.callFunctionOn` calls outside the runtime's isolated worlds. The main-world spy saw nothing in 250 runs, and the page saw no symbol, property, cancelled event or stopped event.
- SECURITY.md describes the listener accurately as isolated and position-only. It should also say that the listener is removed after the step, once W14 is fixed.
- No new dependency: `package.json` and `pnpm-lock.yaml` are unchanged by the remediation. No typed value is printed by the new code.

### AGENTS.md compliance (remediation diff 2da6335..33aef01)
- **Strict TDD**: RED is recorded for 10.1 to 10.4 with real failing values. Examples: a 7 ms lookup came out as 100; a read-back took 10 040 ms against a 100 ms budget; the next marker came at 3571 ms against 2500; a detached element read `[0, 0]`; the guard failed 8 of 8 loops against the 1a6c47a preludes. Every named test file exists and passes.
- **Gates**: clean. Test files stay under 800 lines (`wheel-prelude.test.ts` 581 after the rig moved to `tests/support/wheel-rig.ts`, 259). Changed source files are 93 to 212 lines.
- **Size limits**: the new prelude helpers are small (see design 17). The prelude JavaScript is still not lint-gated: W7, accepted follow-up.
- **Architecture**: the change stays inside `src/script-generation/domain/`; `deps:check` passes.
- **Headless**: every committed test and every probe ran headless. Probes used only the fixture server and temporary folders. No real profile and no `recordings/` folder was touched.
- **Commits**: 4cdcceb, 37b719d, ce9bec0, ac79d00 and 33aef01 are Conventional Commits in English by the owner. None has AI attribution or a `Co-Authored-By` trailer.
- **Branch**: `feat/certificate-vault`, not `main`. Nothing was pushed.

### TDD Compliance
| Check | Result | Details |
|-------|--------|---------|
| TDD Evidence reported | Yes | "TDD Cycle Evidence (Phase 10)" in `apply-progress.md` and Engram #1799 (10.1 to 10.4; 10.5 to 10.7 are a decision, docs and gates). |
| All tasks have tests | Yes | 10.1 to 10.4 name their test files. |
| RED confirmed (tests exist) | Yes | `scroll-prelude.test.ts`, `wheel-prelude-finish.test.ts`, `human-input-vanishing-target.test.ts`, `wheel-probe.test.ts`, `wheel-prelude.test.ts`, `wheel-plan-prelude.test.ts`, `generated-script-wheel-ticks.test.ts` exist. |
| GREEN confirmed (tests pass) | Yes | All pass in both quality runs and in coverage. |
| Triangulation adequate | Partly | C4 and W12 are triangulated (bound, gone, gone before, stopped short, no tick, failure). Listener removal (W12f survives), a read-back inside an iframe (C4d survives) and a stable window that restarts (S13c survives) have no test. Nothing covers a page with long tasks (C5). |
| Safety Net for modified files | Yes | 13/13, 47/47, 55/55 recorded; the rig was extracted with the suite green. |

**TDD Compliance**: 5/6 checks passed

### Test Layer Distribution (test files touched by the remediation)
| Layer | Tests | Files | Tools |
|-------|-------|-------|-------|
| Unit | 86 | 5 | vitest (`new Function` prelude loaders, virtual clock, fakes), plus the 5 regenerated goldens |
| Integration | 22 | 3 | vitest + headless Patchright Chromium |
| E2E | 0 | 0 | none touched |
| **Total** | **108** | **8** | |

### Changed File Coverage
| File | Line % | Branch % | Uncovered Lines | Rating |
|------|--------|----------|-----------------|--------|
| `wheel-prelude.ts`, `scroll-prelude.ts`, `wheel-plan-prelude.ts`, `wheel-probe-prelude.ts` | 100 | 100 | none | Not meaningful: each module exports a string, so V8 cannot measure the JavaScript inside. The loaders, the integration tests, the 64 mutants and the probes cover the runtime behavior. |

**Average changed-file coverage**: no measurable TypeScript module changed. The totals are unchanged: 98.15% statements, 94.83% branches, 98.37% functions, 98.99% lines.

### Assertion Quality
**Assertion quality**: All assertions verify real behavior.
- No tautologies.
- Each negative assertion has a positive companion with the same setup:
  - `not.toContain('scrollTo')` pairs with `toContain('scrollTo')` in the "gone before" test.
  - `not.toContain('positionOf')` pairs with the test that expects one `positionOf` lookup of 50 ms.
  - `toBeNull` for an element removed without a scroll pairs with the `[0, LIST_OFFSET]` cases.
- The call counts (`finishes` of length 1, one read-back lookup) are the behavior under test.
- The browser guard asserts five exact positions and that at least one run wheeled.

### Quality Metrics
**Linter**: No errors (`lint:strict`). The JavaScript held in preludes is not linted (W7).
**Type Checker**: No errors (node, in-page, tests).

### Issues Found

**CRITICAL**

- **C5. On a page with long main-thread tasks, a recorded wheel lead holds the scroll step's marker up to +171 ms.**
  - **Evidence:**
    - 43 of 80 replays at 33aef01 had the scroll marker more than 100 ms late, against 1 of 79 at 2da6335. The setup was a generated script on the shadow-tree page with a 150 ms task every 200 ms.
    - Traced: the settle ended 184 to 195 ms past the deadline in 22 runs; the release or detach waited about 150 ms in 3.
  - **Cause:** the end of the lead is not bounded by the deadline. S10 still lets one settle poll start inside `LEAD_END_MARGIN_MS`, and its read waits for the long task; the probe release and the session detach are awaited before the marker. S11 made the wheel run on such pages where it used to be skipped.
  - **Breaks:** "Recorded-mode budget" (wheel MUST end at its offset; ±100 ms) and "Absolute-offset scheduling".
  - **Fix direction:** in a recorded window, no settle poll that can end past the deadline (the read-back covers a late tick), and race the release and detach against `deadline + LEAD_END_MARGIN_MS`. Optionally, race every recorded lead in `at()` and let `perform` await its remainder.
  - **RED:**
    - a virtual-clock unit test with 150 ms reads and with a 150 ms release, each expecting `lead` to end by `deadline + LEAD_END_MARGIN_MS`;
    - a 10-replay integration test on a busy `scroll-shadow` variant, expecting every scroll marker within +100 ms.

**WARNING**

- **W13. W12 does not hold for a page that removes the element from a capture-phase listener.**
  - The replay's listener sees a detached element and stores `[0, 0]`, the reading the apply ran into. The step then fails strictly after the element timeout.
  - Measured with a capture listener on `document`, on the list registered at page load, and on the shadow root: 12 of 12 input-rig runs and 6 of 6 generated-script runs that reached the goal.
  - The failure is loud and equals the pre-W12 behavior, so this rates as a WARNING. Design 21 and the comment in `wheel-probe-prelude.ts` overstate the ordering.
  - Fix direction:
    - Register the isolated-world capture listener on the first node of the event path: `window` for an element in the document, or the target's shadow root. Element scroll events do not cross a shadow boundary. This runs before every page capture listener except one registered earlier on that same node.
    - Correct design 21.
    - RED: the `captureDoc` and `captureTarget` cases of `vanish3.test.ts` as integration tests.
- **W14. The scroll listener is never removed when the target has no clear wheel point.**
  - `inSession` returns at `probe.state.fractions.length === 0` before the `try`/`finally` that releases the probe. For `#wheelless` and `#covered` the listener kept running after the step in both modes (count 1 → 4).
  - Mutant W12f (release never removes the listener) survives.
  - Invisible to the page and position-only, but it is neither removed nor bounded.
  - Fix direction:
    - Release the probe on every path once it has been armed. Move the fractions check inside the `try`.
    - RED: `rig({ fractions: [] })` expects `releaseWheelProbe@7` and `@8` in the log.
    - An integration test that checks, after a scroll step, that a page scroll no longer reaches the listener, for example with a counter in a test-only build of the probe.
- **W15. "A block while typing … types no key after it" is flaky (pre-existing).**
  - 1 of 20 isolated runs and 3 of 21 runs under parallel load saw one more character after the abort than at it.
  - A `pressSequentially` already in flight when the failure is raised cannot be cancelled. It completes after the guard has rejected and types one key.
  - The scenario says "no further key … is sent".
  - Fix direction (owner decision):
    - Either state that at most the key already in flight may land, and assert that with the fixture's key log timestamps against the failure time;
    - or shrink the window: focus once in the lead, then send keys with `page.keyboard` so no per-key locator resolution precedes the key.
- **W10 (accepted, agreed).** No bounded read-back loop; nothing measured needs it (Focus 3). The remaining residual is the 50 ms read-back lookup timing out on a heavily loaded page (3 of 40 runs), which a loop would not close.
- **W7 (carried over, accepted).** Prelude JavaScript is not lint-gated; `sendTicks` and `wheelOn` take five parameters; `armWheelProbe` is 80 lines with nested helpers.

**SUGGESTION**

- **S14.** The W11 guard misses the pre-fix wheel about 5% of the time with five replays (p = 0.45 per replay off, pooled 36 of 80), not 1.3%. Ten replays (about 11 s more) or three scroll steps per replay bring it to about 0.25%.
- **S15.** Read-back hardening:
  - The re-apply after a read-back that saw the element moved uses the strict `scrollTo`. `scrollWithin` with the read-back bound would remove the last strict lookup a finish can reach without a recorded reason.
  - Add a unit test for `positionOf` with a two-element chain that asserts the frame-host bound. Mutant C4d survives.
- **S16.** S11 claims too much:
  - The last tick is still dropped in 6 of 65 idle runs at 600 ms (9%), because a burst's slow call takes about 56 to 65 ms against a 15 ms budget.
  - 15 of 80 runs at 600 ms now skip the wheel, because the approach deadline uses the natural span.
  - Correct the wording in design 11, `tasks.md` and `apply-progress.md`. Consider computing the approach deadline from the fitted plan so that a longer natural plan does not skip the whole wheel.
- **S17.** Mutant S13c (the stable window never restarts) survives. Add a human-mode unit case where late ticks keep the position moving for longer than `WHEEL_STABLE_MS`, short of the expected position, and assert that the settle waits for them.

### Verdict
FAIL

All gates exit 0 (quality twice, coverage, build), 61 of 64 mutants are killed, and C4 is fixed:
- C4: a removed element no longer delays later steps; next markers +0 to +2 ms where round 2 measured +9.4 s.
- C2 stays fixed: 0 off in 214 ticking traced runs and 0 of 204 forced races.

The round-3 changes introduce C5. On a page with long main-thread tasks, the wheel now runs where it used to be skipped. Its settle still polls inside the margin after the deadline, and its probe release is awaited before the marker, so the scroll marker comes up to 171 ms late in more than half of the replays. Route to sdd-apply with the bounded settle and release, and the RED tests above. W13 and W14 should go in the same pass because they share the probe code.
