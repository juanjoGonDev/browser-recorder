```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:e765525c6802c886b37d75fe66b7eaa5cacfcb0d4ae0463ec4e2dce3dd7d6e1e
verdict: fail
blockers: 1
critical_findings: 1
requirements: 13/15
scenarios: 81/81
test_command: pnpm quality && pnpm test:coverage
test_exit_code: 0
test_output_hash: sha256:bca74158d0487403ad5b147cb202aab5af6b8b08de621d86f11daae90fed2416
build_command: pnpm build
build_exit_code: 0
build_output_hash: sha256:d0adce0fcaca44b2bdd8c0f3b57eed849835e6b6205a3d7c02ee8e9c4bdbf392
```

## Verification Report

**Change**: human-input-simulation (re-verify, round 2, after the second remediation)
**Version**: delta specs human-input-simulation (10 requirements, 52 scenarios) and script-generation (5 modified requirements, 29 scenarios): 15 requirements, 81 scenarios, counted from `specs/*/spec.md` at 2da6335. The remediation added the scenario "Late tick" to "Wheel scroll".
**Mode**: Strict TDD
**Candidate**: branch `feat/certificate-vault` at 2da6335. Remediation commits: 6cc84e0 (C2), 8e456e8 (C3), 77e7ecb (W8, W9), 2da6335 (docs).
**Isolation**: the gates ran in the main worktree, which was clean before them and after them. Every probe, stress run and mutant used scratch copies under `/private/tmp/claude-501/s/800133669248/scratchpad/hisv-reverify2/` (kept on disk):
- `head`, `head2`: `git archive 2da6335` plus `node_modules`, for the mutants (reverted with `git checkout` after each one) and the real-test loops. `probe`: the same tree plus the probe tests and three probe-only fixtures (`scroll-shadow-trace.html`, `scroll-shadow-busy.html`, `scroll-shadow-vanish.html`) and a CDP wrapper in `tests/support/input-scenario.ts` that also records function names and contexts.
- The control run used the round-1 copy of 1a6c47a (`../hisv-reverify/flake-head`).
- `tools/`: probes (`shadow-flake2.test.ts`, `wheel-order2.test.ts`, `cdp-readback.test.ts`, `vanish.test.ts`, `late-target-focused2.test.ts`), runners (`c2-matrix.sh`, `order-matrix.sh`, `control.sh`, `real-runs.sh`, `w9.sh`, `gates.sh`, `mutants.sh`, `run-mutants.mjs`), the catalogue (`catalogue2.mjs`) and the analysis scripts (`analyze2.py`, `analyze-order.py`). Results: `shadow-flake2.jsonl`, `wheel-order2.jsonl`, `late-target-focused2.jsonl`, `cdp-readback.jsonl`, `vanish.jsonl`, `w9-moves.jsonl`, `mutantsA.tsv`, `mutantsB.tsv` and `logs/`.
**Evidence revision**: sha256 of the 2da6335 commit id, both quality logs, the coverage and build logs, both mutant tables, the probe results above, `logs/real-test-runs.txt` and `logs/w9.txt`. `test_output_hash` covers the first quality log plus the coverage log.
**Persistence**: the validator is still unavailable (gentle-ai 3.7.0 answers `unknown command "sdd-verify-validate"`). The report is persisted because the orchestrator asked for it explicitly, as in the previous runs. The envelope counts were checked by hand against the specs.

### Previous runs

- 1dd312a: FAIL, 1 CRITICAL (C1), 7 WARNING, 6 SUGGESTION.
- 1a6c47a: FAIL, 2 CRITICAL (C2, the wheel tick after `scrollTo`; C3, the double-spent clear bound), 3 WARNING (W7, W8, W9), 3 SUGGESTION (S7, S8, S9).

| Finding | Status at 2da6335 |
|---|---|
| C1 | Fixed (round 1). All 15 C1 mutants are killed, C1m now by 3 tests. |
| C2 | Fixed. 0 of 170 traced runs that ticked ended off by a tick (the same 600 ms recording on 1a6c47a: 20 of 33). The read-back corrected 144 of 204 forced races with no miss. A residual window remains (W10). |
| C3 | Fixed. A late focused fill prints its marker +1 to +3 ms after the offset (was +537 to +543). C3a, the exact old bug, is killed by 3 tests. |
| W1 to W6 | Still resolved: the guard mutants M12a-f, M12h and M12j are killed. |
| W7 | Accepted follow-up, carried over. |
| W8 | Resolved: the late-target tests assert the action, with a focused fill. |
| W9 | Resolved: 3 of 3 idle and 8 of 8 under 12 busy loops; 48 to 51 moves against 80 planned. |
| S7, S8 | Applied (design decision 18; `withSession({ page, chain, lookupMs }, run)`). |
| S9 | Applied, but the "40 of 40 exact" evidence it records came from runs with no tick (W11). |

### Completeness
| Metric | Value |
|--------|-------|
| Tasks total | 49 |
| Tasks complete | 49 |
| Tasks incomplete | 0 |

`tasks.md` has 49 checkboxes, all `[x]`: P0 to P7 (32), Phase 8 (10) and Phase 9 (7). Phase 9 matches the code: 9.1 in 6cc84e0, 9.2 in 8e456e8, 9.3 and 9.4 in 77e7ecb, 9.5 in 6cc84e0 and 2da6335, 9.6 in 2da6335 (goldens in 6cc84e0 and 8e456e8), 9.7 confirmed by the gates below.

### Build & Tests Execution
**Build**: Passed. `pnpm build` exit 0.

**Tests**: Passed. `pnpm quality` exit 0 in both runs (20:37 and 20:39).
- typecheck (node, in-page, tests), `lint:strict`, `format:check` ("All matched files use Prettier code style!"), `deadcode` and `deps:check` ("no dependency violations found") were clean.
- Vitest: 354 files passed, 2 skipped; 4035 tests passed, 7 skipped, in both runs. The 7 skips are the opt-in suites.

**Coverage**: `pnpm test:coverage` exit 0 (4035 passed): 98.15% statements, 94.83% branches, 98.37% functions, 98.99% lines.

**Flakes**: none. Both quality runs, the coverage run, 32 isolated runs of the shadow-tree tests, the mutant baseline (668 of 668) and 11 runs of the pointer compression test (8 under load) all passed on the first try.

### Focus 1: C2 under idle conditions

**Traced probe** (`shadow-flake2.test.ts`). The #deep recording of `generated-script.test.ts`, replayed through the real generated script with a traced runtime; a scroll listener in a probe-only copy of the fixture records when each scroll lands. Where #deep ends is read at two report clicks, 700 ms and 1500 ms after the scroll step. Idle and sequential unless noted.

| Recording (tree) | Runs | Ticked | Off by a tick | Settle saw the expected position | Read-back moved, re-applied |
|---|---|---|---|---|---|
| #deep 217 at 200 ms, the real test's recording (2da6335) | 60 | 0 | 0 | n/a | 0 |
| #deep 217 at 600 ms (2da6335) | 80 | 77 | 0 | 77 of 77 | 0 |
| #deep 517 at 1000 ms, multi-burst (2da6335) | 40 | 40 | 0 | 40 of 40 | 0 |
| #deep 217, human mode (2da6335) | 30 | 30 | 0 | 30 of 30 | 0 |
| busy page, 60 ms task every 80 ms, 1000 ms (2da6335) | 40 | 17 | 0 | 17 of 17 | 0 |
| busy page, 150 ms task every 200 ms, 1000 ms (2da6335) | 40 | 6 | 0 | 6 of 6 | 0 |
| **control**: #deep 217 at 600 ms (1a6c47a, before the fix) | 40 | 33 | **20** (all `[0, 317]`) | n/a | n/a |

- 117 idle recorded runs ticked; 170 ticked in total. None ended off by a tick at either report. The control shows the probe catches the bug when it is there.
- The settle never reached its limit: in every ticking run it saw the position the ticks lead to, so the read-back never had to correct anything.
- The scroll step's marker was +0 to +3 ms late in all 260 recorded runs. The settle ended at most 12 ms after the lead's deadline (busy page), inside `LEAD_END_MARGIN_MS`.
- Every recorded run that ticked dropped its last tick (S11), so the exact `scrollTo` always did the last 17 px.
- Main world: 230 runs recorded the fixture's spy (170 of them ticked); all had 0 page API calls, no new global and no own property on #deep.

**Landing lag** (from the scroll events of #deep):

| Load | Any tick, after its `mouse.wheel` returned | Last tick, after it returned | Any tick, from the call start | Last landing to read-back |
|---|---|---|---|---|
| idle, 600 ms | p50 28, max 70 ms | p50 9, p90 16, max 18 ms | p50 65, max 85 ms | min 104, p50 138 ms |
| idle, 1000 ms (517) | p50 16, max 70 ms | p50 16, max 18 ms | max 85 ms | min 148 ms |
| idle, human mode | p50 16, max 67 ms | max 18 ms | max 81 ms | min 70 ms |
| 60 ms tasks every 80 ms | p50 60, max 91 ms | max 64 ms | max 147 ms | min 152 ms |
| 150 ms tasks every 200 ms | p50 41, max 158 ms | max 158 ms | max 192 ms | min 184 ms |

**Browser-level check** (`wheel-order2.test.ts`). Raw `mouse.wheel` ticks over #deep, then after 0, 5 or 10 ms either the bare `scrollTo` (the round-1 check) or the runtime's `finish`, forced to read back as after a wheel lead that ticked. Where #deep is right after and 300 ms later:

| Setup | Bare `scrollTo`: off by a tick | `finish`: off by a tick | `finish`: read-back saw a moved element, re-applied |
|---|---|---|---|
| 1 tick, unthrottled | 8 of 30 | 0 of 30 | 15 |
| 1 tick, CPU throttled 4x | 15 of 30 | 0 of 30 | 16 |
| 1 tick, CPU throttled 6x | n/a | 0 of 30 | 16 |
| 3 ticks back to back, unthrottled / 4x | n/a | 0 of 20 / 0 of 20 | 19 / 20 |
| 1 tick, 60 ms tasks every 80 ms | 19 of 30 | 0 of 30 | 20 |
| 1 tick / 3 ticks, 150 ms tasks every 200 ms | n/a | 0 of 24 / 0 of 20 | 19 / 19 |

In total, the bare `scrollTo` ended off by a tick in 42 of 90 races and `finish` in 0 of 204. One re-apply was always enough, also for three ticks and for 150 ms long tasks. The read-back makes a wheel scroll's `perform` about 50 ms longer (52 to 97 ms against 3 to 10 ms). That time comes after the marker.

**Real test file**: `generated-script.test.ts -t "inside shadow trees"`, 32 isolated runs on the pristine copy: 32 passed. At 200 ms the wheel never ticks any more (0 of 60 traced runs), so these runs do not exercise the C2 path (W11).

**Remaining race window.** A tick can still end the element off only if both of these hold:
1. The settle ends at its limit without seeing the position the ticks lead to.
2. The tick lands after the read-back, which runs `WHEEL_READBACK_MS` plus one isolated-world read after the exact `scrollTo`. In recorded mode that is at least `LEAD_END_MARGIN_MS` + `scrollTo` + 40 ms after the deadline, so at least about 165 ms after the tick end.

Neither happened in any run. The slowest tick seen landed 158 ms after its call returned, on a page with 150 ms long tasks. There the settle's own read was held up by the same long task and returned after the tick had landed. In every trace, Chromium applied a queued wheel before it ran an isolated-world call queued after it. So one re-apply with no final check is enough for everything measured. A bounded loop would close the theoretical rest for about 30 to 40 ms more per corrected scroll: read again one poll after a re-apply, at most two or three times. W10 records this as a WARNING, as requested.

### Focus 2: C3

- **Marker.** `late-target-focused2.test.ts`, 5 runs of the 4 late targets, recorded, offset 600 ms, target attached at 1.5 s. Every marker was +1 to +3 ms after the offset; the focused fill too (+1, +2, +2, +1, +2), where 1a6c47a gave +537 to +543. The actions after the marker happened every time: list at 400, click registered, value exact.
- **Mutants.** C1m (both clear calls unbounded) and C3a (the fill reuses the read bound, the exact old bug) each fail 3 tests: `typing-prelude.test.ts` > "spends one bound on the whole clear…" and "asks each call of the clear for what is left…", plus `human-input-lead-bounds.test.ts` > "a late focusedFill target > keeps the step marker…". C3b (read unbounded) and C3c (fill capped at `KEY_TIMEOUT_MS` only) are killed by the same tests.
- **Not skipping `fill('')` when `inputValue` fails is sound.**
  - When the field is missing, the read uses up the window, the fill gets `boundedMs(...)` = 1 ms, and the cost is one protocol round trip (the markers above).
  - When the field is there but unreadable (contenteditable), the clear still empties it. Typing then starts from empty, and the person's keystrokes are reproduced without an append that only the closing fallback `fill(value)` would undo.
  - Skipping would save one round trip only when the deadline has already passed. Neither option affects the final value: `finish` is the strict point.

### Focus 3: W8 and W9

- **W8.** The 4 late-target tests now read the outcome after `step(...)`: the list at 400, `dataset.clicks` equal to `'1'`, and the value for the fill and the focused fill. The element is attached at 1.5 s and the marker is due at 600 ms, so the action necessarily waited for it after the marker. The exact click count also shows the lead did not click.
- **W9.** The baseline is now a human-mode run with the same seed, which sends every planned move. The test passed 3 of 3 runs idle and 8 of 8 under 12 `yes` loops. A scratch copy that logs the counts showed 49, 49 and 49 recorded moves idle, and 48 to 51 under load, against 80 planned. The lower bound (more than 10) has a wide margin. The marks stayed +0 to +3 ms after their offsets.

### Focus 4: regressions

**Mutants**: 42 on `head` and `head2`, after a clean baseline of the same suites (41 files, 668 tests passed). **40 killed, 2 survived.** As before, the five goldens embed the prelude text, so golden failures do not count as kills.

| Group | Mutants | Result |
|---|---|---|
| C1 (lead lookups bounded and raced) | C1a to C1o (15) | All killed. The integration lead-bounds test kills C1a, C1b, C1c, C1h, C1j, C1k, C1l and C1m; the others die in unit tests only. |
| C3 | C3a, C3b, C3c | All killed, 3 tests each. |
| f07d71e | F1, F2, F3 | All killed (F1 and F3 also by `human-input-pointer.test.ts`). |
| W1 guards | M12a-f, M12h, M12j | All killed, in unit tests (the `*-prelude-failure` files and `script-prelude-input.test.ts`). |
| C2 (new code of 6cc84e0) | C2a no read-back; C2b no re-apply; C2c no settle reserve; C2d pre-fix settle; C2f no read-back wait; C2g ticks never flag the finish; C2h flag never cleared; C2i no expected position; C2k ticks past the tick end; C2l ticks end at the deadline; C2m human settle does not wait | All killed, **by the unit tests only**: `human-input-wheel-typing.test.ts` (including the new recorded guard) passes every one of them (W11). |
| C2 | C2e: the settle without the two-read allowance | **Survived** (S12). |
| C2 | C2j: the read-back swallows the replay failure | **Survived**: no test covers a failing read-back (see C4). |

**CDP trace of the read-back** (`cdp-readback.test.ts`). A recorded and a human run, each wheeling an inner list, a list in a shadow root and the page:
- No `Runtime.enable` or `Console.enable`.
- The only methods were `Page.getFrameTree`, `Page.createIsolatedWorld`, `Runtime.callFunctionOn` and `Page.getLayoutMetrics`.
- Every `Runtime.callFunctionOn` ran in an isolated world the runtime created: 0 calls outside them.
- The read-back showed up as `armPositionProbe` (2 calls: the list and the shadow list) and `readWindowPosition` (1 call: the page).
- All three ended exact (list 517, shadow 317, window `[0, 300]`).

The committed CDP test (`human-input-pointer.test.ts` > "never enables Runtime or Console…") only clicks, so it does not reach the read-back; this probe does. No page-world code is added: `positionOf` uses the existing dispatch technique, and the shadow-tree probe runs above recorded no main-world side effect.

### New finding: the read-back waits the strict element timeout (C4)

**What happens.** `finish` reads the position back through `scrolling.positionOf(page, chain)`. That calls `withSession({ page, chain })` without a `lookupMs`, so the lookup falls back to `strictLookupMs`, which is `elementTimeoutMs`: `DEFAULT_WAIT_MS`, 10 000 ms, in generated scripts. If the page removes the scrolled element as soon as it reaches its position (in its own scroll handler), the element is gone 40 ms later. The dispatch then waits the full timeout before `readBack` turns the error into `null`.

**Evidence (`vanish.test.ts`, `scroll-shadow-vanish.html`):**

| Run | Result |
|---|---|
| Generated script at 2da6335, recorded, #deep 217 at 600 ms, the page removes #deep once it is at 217 (4 runs) | The exact `scrollTo` ended at about 608 ms. The read-back returned `null` at 10 660 to 10 671 ms. `::step 3` (offset 1300) printed at 10 662 to 10 675 ms and `::step 4` (offset 2100) at 10 701 to 10 703 ms, about 9.4 s and 8.6 s late, in 4 of 4 runs. |
| Input rig (element timeout 2 s), recorded, list 517 at 1500 ms, next step at 2500 ms | Next marker at 3567 ms, +1067 ms. The same page without the removal: 2502 ms. |
| The same page at 200 ms on 2da6335 (no tick, so no read-back), 2 runs; and at 600 ms on 1a6c47a (no read-back), 3 runs | Next markers on time: 901 and 1702 ms; 1302 and 2100 to 2102 ms. |

**Why it matters.**
- It breaks "Recorded-mode budget": in recorded mode the script "MUST NOT delay any step past its recorded offset because of simulation", and "the ±100 ms tolerance MUST hold". It also breaks script-generation "Absolute-offset scheduling".
- It was introduced by 6cc84e0. The comment above `readBack` says "an element that went away leaves nothing to correct", but the code waits the strict timeout first.
- The trigger is narrow: the page has to remove the scrolled element, without a replacement that matches the same locator, within about 40 ms of the exact scroll. Its effect is large, though: every later step is about 9 s late until the recording has a longer gap.
- This report rates it CRITICAL, by the same standard as C3: a narrow trigger, a measured marker violation, a simple fix.

**Fix direction.**
- Give the read-back a short lookup bound. For example, `positionOf(page, chain, lookupMs)` with `() => PROBE_TIMEOUT_MS`, or a named read-back constant. The element was found by the `scrollTo` a few milliseconds earlier, so a lookup that waits means it went away.
- RED tests:
  - a unit test where `positionOf` or the dispatch waits for its timeout, which checks that `finish` ends within that bound;
  - an integration test where the list is removed once scrolled, which checks that the next marker stays on its offset;
  - a unit test that `readBack` rethrows when the replay failed. This one kills C2j.

### Spec Compliance Matrix

Abbreviations:
- `I-PTR`: `tests/integration/script-generation/human-input-pointer.test.ts`
- `I-WT`: `.../human-input-wheel-typing.test.ts`
- `I-LB`: `.../human-input-lead-bounds.test.ts`
- `I-STR`: `.../human-input-strictness.test.ts`
- `I-PIN`: `.../input-protocol-pins.test.ts`
- `I-PROBE`: `.../wheel-probe.test.ts`
- `I-GEN`: `.../generated-script.test.ts`
- `U-*`: `tests/unit/script-generation/*.test.ts`

Every test named below passed in both `pnpm quality` runs and in `pnpm test:coverage`.

#### human-input-simulation (52 scenarios)

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Pointer approach | Click is preceded by a curved path | `U-pointer-path-prelude > is curved…`, `I-PTR > moves along a curve…` | ✅ COMPLIANT |
| Pointer approach | Dblclick, hover and check | `I-PTR > hovers the menu…and a dblclick lands too`, `I-PTR > checks a box…`, `U-input-prelude` | ✅ COMPLIANT |
| Pointer approach | Drag approaches and carries | `I-PTR > holds the button while the drag carries…`, `> drops an element on an HTML5 drop zone`, `U-input-prelude > approaches the source…` | ✅ COMPLIANT |
| Pointer approach | Select-option approach only | `I-PTR > checks a box and picks an option without a button event` | ✅ COMPLIANT |
| Pointer approach | Short move uses a short path | `U-pointer-path-prelude > gets more steps for a longer distance…` | ✅ COMPLIANT |
| Pointer approach | Inner point | `U-pointer-path-prelude > is strictly inside the box…`, `> is not the centre by default…` | ✅ COMPLIANT |
| Per-page pointer position | Second step starts where the first ended | `I-PTR > starts the second approach where the first one ended`, `U-pointer-prelude` | ✅ COMPLIANT |
| Per-page pointer position | First move | `U-pointer-path-prelude > starts from the given point and from a visible random one…` | ✅ COMPLIANT |
| Per-page pointer position | Pages are independent | `U-pointer-prelude > does not carry over to a new page…` | ✅ COMPLIANT |
| Per-page pointer position | Viewport size is null | `I-PIN > reads the visible area with viewport null…` | ✅ COMPLIANT |
| Per-page pointer position | Metrics unreadable | `U-pointer-prelude > does not move when the layout metrics cannot be read…` | ✅ COMPLIANT |
| Targets inside iframes | Click inside an iframe | `I-PTR > clicks inside an iframe where the approach ended` | ✅ COMPLIANT |
| Targets inside iframes | Frame and main frame share the pointer | `U-pointer-prelude > is shared by two locators of one page…` | ✅ COMPLIANT |
| Moving or covered targets | Target moved during the approach | `U-pointer-prelude > gives no position when the point is outside the fresh box…`, `U-input-prelude` | ✅ COMPLIANT |
| Moving or covered targets | Target still in place | `U-pointer-prelude > does a trial at the position inside the fresh box…`, `I-PTR` iframe test | ✅ COMPLIANT |
| Moving or covered targets | Covered target keeps strict failure | `I-STR > fails a click on a covered target with the strict timeout…` | ✅ COMPLIANT |
| Moving or covered targets | Unmeasurable target | `U-pointer-prelude > does not move when the box cannot be measured`, `I-GEN > keeps a click on a missing element strict…` | ✅ COMPLIANT |
| Moving or covered targets | Motion error is swallowed | `U-pointer-prelude > answers with no position when a move throws…`, `U-input-prelude` | ✅ COMPLIANT |
| Wheel scroll | Wheel reaches the position | `I-WT > scrolls an inner list exactly…` (human), `I-WT > ends exactly on every goal of recorded scrolls that wheel in a short window` (recorded), `U-wheel-plan-prelude`; probes: 117 recorded ticking runs exact | ✅ COMPLIANT |
| Wheel scroll | Non-wheel box finished by scrollTo | `I-WT > scrolls a box that takes no wheel…`, `U-wheel-prelude > stops after a few bursts that make no progress…` | ✅ COMPLIANT |
| Wheel scroll | No overshoot into outer scroller | `I-STR > wheels a list to its very end without scrolling the page behind it` | ✅ COMPLIANT |
| Wheel scroll | Late tick | `U-wheel-prelude > a tick that lands after its call returned` (lags 20 to 90 ms, a dropped tick, human mode, read-back at 110 ms, bounded settle), `I-WT` recorded guard | ✅ COMPLIANT (only the unit tests fail without the fix; W11) |
| Wheel scroll | Bounded wait | `U-wheel-prelude > stops at its bound while the position keeps changing`, `> lets the settle wait for the tick to land but never past the deadline plus two polls` | ✅ COMPLIANT |
| Wheel scroll | Shadow root target | `I-WT > scrolls a list inside a shadow root exactly` (human, ticks), `I-GEN > inside shadow trees` (2 tests, 32 of 32 runs; recorded at 200 ms, no tick) | ✅ COMPLIANT |
| Key-by-key typing | One key event per character | `I-WT > types one key down and up per character…` | ✅ COMPLIANT |
| Key-by-key typing | Exact value with special characters | `I-WT > ends a multi-line value with quotes and a euro sign exactly`, `U-script-prelude-fill` | ✅ COMPLIANT |
| Key-by-key typing | Pauses after punctuation | `U-typing-rhythm-prelude > pauses longer after a space…`, `> pauses even longer after punctuation…` | ✅ COMPLIANT |
| Key-by-key typing | Click into the field first | `I-WT > clicks into a field that has no focus before typing` | ✅ COMPLIANT |
| Key-by-key typing | Skip the click after a click on the same target | `I-WT > skips the click into a field that a click just focused`, `U-input-context` | ✅ COMPLIANT |
| Key-by-key typing | Skip the click after Tab | `U-input-context > is true right after a Tab press`, `U-generate-script`, `U-typing-prelude` | ✅ COMPLIANT |
| Key-by-key typing | Fill fallback | `U-typing-prelude > fills with the value when the typed text differs`, `> recovers a field that dropped keys…` | ✅ COMPLIANT |
| Key-by-key typing | Password privacy | `I-STR > a typed secret > is in no evidence file…`, `> is in no output when typing it fails…`, `I-WT > prints a typed secret nowhere`, `U-script-prelude-fill` | ✅ COMPLIANT |
| Recorded-mode budget | Step stays on its offset | `I-PTR > lands each recorded step on its offset within the tolerance` | ✅ COMPLIANT |
| Recorded-mode budget | Late target | `I-LB > a late scroll / click / fill / focusedFill target > keeps the step marker on its offset, and the action after it still happens`; `U-typing-prelude` clear-bound tests | ✅ COMPLIANT (the requirement is still broken by C4) |
| Recorded-mode budget | Failure during a lead | `I-LB > … aborts the step at once…`, `I-WT > a block while typing in recorded mode…`, `U-*-prelude-failure`, `U-script-prelude-input > … blames the step it came from` | ✅ COMPLIANT |
| Recorded-mode budget | Compression of a pointer approach | `U-pointer-prelude > skips the moves it is already late for…`, `I-PTR > compresses an approach…` | ✅ COMPLIANT |
| Recorded-mode budget | Compression | `U-typing-prelude > compresses the rhythm…`, `> ends the typing at the deadline…`, `U-wheel-prelude > compresses the ticks into a short window…` | ✅ COMPLIANT |
| Recorded-mode budget | Fallback to the instant action | `U-typing-prelude > types nothing, clicks nothing…`, `U-script-prelude-fill` | ✅ COMPLIANT |
| Recorded-mode budget | Pointer fallback | `I-PTR > runs an instant action when the gap is too short for any motion` | ✅ COMPLIANT |
| Recorded-mode budget | Drag carry bounded by the next step | `U-input-prelude > bounds the carry by the next step…`, `> releases the button when the drop cannot be reached…` | ✅ COMPLIANT |
| Recorded-mode budget | Already late step | `I-PTR` instant-action test, `U-pointer-prelude > moves nothing when the deadline leaves no room…`, `U-wheel-prelude > looks up nothing when the window is below the floor…` | ✅ COMPLIANT |
| Human mode adds natural duration | Natural duration | `U-input-prelude > runs the lead in perform without a deadline in human mode…`, `U-pointer-prelude` | ✅ COMPLIANT |
| Human mode adds natural duration | Inter-step delay unchanged | `U-timing-prelude > keeps the seed-7 inter-step waits byte-identical…` | ✅ COMPLIANT |
| Determinism under seed | Same seed, same input | `I-PTR > gives the same pointer path twice for a seed…`, `U-typing-rhythm-prelude` | ✅ COMPLIANT |
| Determinism under seed | Different seed | `I-PTR` (same test, seed 8 differs) | ✅ COMPLIANT |
| Determinism under seed | Inter-step delays preserved | `U-timing-prelude` characterization | ✅ COMPLIANT |
| Determinism under seed | No seed | `U-timing-prelude` readSeed cases | ✅ COMPLIANT |
| No page-world code and no new dependency | No page code | `I-PTR > never enables Runtime or Console on the sessions it opens`, `I-PIN`, `I-GEN > inside shadow trees > runs nothing in the main world…`; the CDP probe for the read-back | ✅ COMPLIANT |
| No page-world code and no new dependency | Imports unchanged | `U-generate-script > imports only patchright and node builtins in %s`; `package.json` and the lockfile unchanged | ✅ COMPLIANT |
| No page-world code and no new dependency | Markers unchanged | `I-WT > keeps the markers the replay reads…` | ✅ COMPLIANT |
| No page-world code and no new dependency | Failure evidence unchanged | `block-detection > stops when a popup lands on a block page…`, `I-STR > a typed secret > is in no evidence file…` | ✅ COMPLIANT |
| No page-world code and no new dependency | Deterministic output | `U-render-input > is the same when run twice…`, golden byte tests | ✅ COMPLIANT |

#### script-generation (29 scenarios)

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Absolute-offset scheduling | Offset wait | `I-GEN > absorbs a slow step instead of shifting the steps after it` | ✅ COMPLIANT |
| Absolute-offset scheduling | Late step | `I-GEN` late-step cases | ✅ COMPLIANT |
| Absolute-offset scheduling | Pointer motion does not delay the step | `I-PTR > lands each recorded step on its offset…`, `I-LB` | ✅ COMPLIANT (the requirement is broken by C4) |
| Event-to-code mapping | Multi-tab | `U-generate-script` multi-tab golden and page2 cases | ✅ COMPLIANT |
| Event-to-code mapping | Unknown event type | `U-generate-script` unsupported type | ✅ COMPLIANT |
| Event-to-code mapping | Scroll inside a shadow root | `I-GEN > inside shadow trees` (32 of 32 runs), e2e `record-replay-roundtrip > replays scrolls inside shadow roots…` | ✅ COMPLIANT |
| Event-to-code mapping | Same-URL reload awaited | `I-GEN` navigation cases | ✅ COMPLIANT |
| Event-to-code mapping | Cross-URL navigation awaited | `I-GEN` | ✅ COMPLIANT |
| Event-to-code mapping | Earlier navigation never satisfies | `I-GEN`, `U-settle-prelude` | ✅ COMPLIANT |
| Event-to-code mapping | Navigation armed before the action | `I-GEN`, `U-settle-prelude` | ✅ COMPLIANT |
| Event-to-code mapping | Missing navigation | `I-GEN`, `U-settle-prelude` | ✅ COMPLIANT |
| Event-to-code mapping | Click navigation still armed with motion | `U-settle-prelude > arms an input step only when its action runs, after the approach` | ✅ COMPLIANT |
| Event-to-code mapping | Passive plans never arm | `U-settle-prelude > never arms a passive input step` | ✅ COMPLIANT |
| Event-to-code mapping | Click-into-field decided at generation | `U-generate-script > marks a fill after a click on the same field as already focused`, `U-render-input` | ✅ COMPLIANT |
| Timing environment contract | Unknown mode | `U-timing-prelude`, `U-script-prelude` (`banana`) | ✅ COMPLIANT |
| Timing environment contract | Seed feeds both streams | `U-timing-prelude > gives the same values for the same seed…`, `I-PTR` seed test | ✅ COMPLIANT |
| Human timing mode | Range respected | `U-script-prelude` / `I-GEN` human cases | ✅ COMPLIANT |
| Human timing mode | First step | same | ✅ COMPLIANT |
| Human timing mode | Typed fill | `I-WT > ends a multi-line value…` (human) | ✅ COMPLIANT |
| Human timing mode | Sensitive value | `U-script-prelude-fill > prints a sensitive value nowhere` | ✅ COMPLIANT |
| Human timing mode | Seeded determinism | `U-timing-prelude > computes the same sequence for the same seed…` | ✅ COMPLIANT |
| Human timing mode | Rhythm replaces the uniform delay | `U-typing-rhythm-prelude > is skewed…`, `> pauses longer after a space…` | ✅ COMPLIANT |
| Best-effort hover | Hover obscured by a modal | `I-GEN > skips a hover that a modal covers…` | ✅ COMPLIANT |
| Best-effort hover | Hover target missing | `I-GEN > warns and continues when the hover target does not exist` | ✅ COMPLIANT |
| Best-effort hover | Hover that works | `I-PTR > hovers the menu through real mouse moves…` | ✅ COMPLIANT |
| Best-effort hover | CSS menu hover still performed | `I-GEN > still performs the hover of a CSS menu without a warning` | ✅ COMPLIANT |
| Best-effort hover | Skipped hover as last step | `I-GEN > warns about a skipped hover that is the last step, then finishes` | ✅ COMPLIANT |
| Best-effort hover | Click strictness unchanged | `I-GEN > keeps a click on a missing element strict after a skipped hover` | ✅ COMPLIANT |
| Best-effort hover | Hover moves first | `I-PTR > hovers the menu through real mouse moves…` | ✅ COMPLIANT |

**Compliance summary**: 81/81 scenarios compliant. 13/15 requirements are complete:
- "Recorded-mode budget" is broken by C4: no scenario covers it, but the requirement's MUST does.
- script-generation "Absolute-offset scheduling" is broken the same way.

### Correctness (Static Evidence)
| Requirement | Status | Notes |
|---|---|---|
| Pointer approach, Per-page pointer position, Targets inside iframes, Moving or covered targets | ✅ Implemented | Unchanged since round 1. |
| Wheel scroll | ✅ Implemented | The ticks end `WHEEL_SETTLE_RESERVE_MS` before the deadline. The settle waits for the position the ticks lead to. `finish` reads back after a wheel and re-applies once. The wheel is skipped below `MOVE_FLOOR_MS + WHEEL_SETTLE_RESERVE_MS`. A residual window remains (W10). |
| Key-by-key typing | ✅ Implemented | The clear computes each bound right before its call. |
| Recorded-mode budget | ❌ Broken by the read-back | A vanished element makes the read-back wait `elementTimeoutMs` (C4). The leads are bounded and raced. |
| Human mode adds natural duration, Determinism under seed | ✅ Implemented | |
| No page-world code and no new dependency | ✅ Implemented | The read-back runs only in isolated worlds; there is no new protocol domain and no new dependency. |
| Absolute-offset scheduling (delta) | ❌ Broken by the read-back | Same as C4. |
| Event-to-code mapping, Timing environment contract, Human timing mode, Best-effort hover (delta) | ✅ Implemented | The scroll mapping now mentions the read-back. |

### Coherence (Design)
| Decision | Followed? | Notes |
|---|---|---|
| 3 Failure signal | ✅ Yes | Every lead is raced; every inner wait is guarded (M12 kills). The read-back is guarded and rethrows only on a replay failure, but that path is untested (C2j). |
| 11 Wheel run | ⚠️ Partly | Reserve, settle on the expected position, read-back and re-apply as written. The read-back's lookup is the strict one, which the decision does not state, and it can stall the replay (C4). |
| 15 Recorded windows | ✅ Yes | The focused-fill clear is fixed (C3). |
| 17 Layout and lint limits by convention | ⚠️ Partly | `withSession` takes two parameters now. `sendTicks` and `wheelOn` (five parameters each, from P4) are still over the convention: accepted follow-up W7. |
| 18 Failure attribution in a lead | ✅ Yes | The rationale now gives the marker rule (S7). |
| 19 Lead lookups | ✅ Yes | The bound is computed per call; the wheel floor includes the reserve. |
| Open question 2 | ✅ Corrected | It now says the finish depends on the settle and the read-back. |

### Security
- The read-back runs only in isolated worlds: the CDP probe saw 0 `Runtime.callFunctionOn` calls outside them, and no `Runtime` or `Console` domain enabled. The shadow-tree probe saw no main-world side effect in 230 runs. This matches SECURITY.md ("Wheel progress is read in a DevTools isolated world, never in the page's own world").
- No new dependency: `package.json` and `pnpm-lock.yaml` are unchanged by the remediation. No typed value is printed by the new code.

### AGENTS.md compliance (remediation diff 1a6c47a..2da6335)
- **Strict TDD:** RED is recorded for 9.1 (a virtual-clock fake whose tick lands late, `[0, 1000]` against `[0, 900]`) and 9.2 (+543 ms and +2 s of waits). The apply notes record that the browser-level guard passed before the fix. Every named test file exists and passes.
- **Gates:** `lint:strict`, typecheck, `format:check`, `deadcode` and `deps:check` are clean. Test files stay under 800 lines (the largest touched, `wheel-prelude.test.ts`, has 600). The changed source files are 80 to 204 lines.
- **Size limits:** the new prelude functions are short (`finish` 9 lines, `settle` 11, `settleLimit` 5, `positionInWorld` 10). `WHEEL_POLL_MS * 2` is a literal two ("room for two reads"); this is minor and named in the comment.
- **Architecture:** the change stays inside `src/script-generation/domain/`. No feature imports another one, and `deps:check` passes.
- **Headless:** every committed test and every probe ran headless. Probes used only the fixture server and temporary folders, and no real profile or `recordings/` was touched.
- **Commits:** 6cc84e0, 8e456e8, 77e7ecb and 2da6335 are Conventional Commits in English by the owner. None has AI attribution or a `Co-Authored-By` trailer. Each groups one task: fix, fix, test, docs.
- **Branch:** `feat/certificate-vault`, not `main`. Nothing was pushed.

### TDD Compliance
| Check | Result | Details |
|-------|--------|---------|
| TDD Evidence reported | ✅ | The "TDD Cycle Evidence (Phase 9)" table is in `apply-progress.md` and in Engram #1799 (9.1 to 9.4; 9.5 to 9.7 are docs and gates). |
| All tasks have tests | ✅ | 9.1 to 9.4 name their test files. |
| RED confirmed (tests exist) | ✅ | `wheel-prelude.test.ts`, `scroll-prelude.test.ts`, `wheel-prelude-failure.test.ts`, `typing-prelude.test.ts`, `human-input-lead-bounds.test.ts`, `human-input-pointer.test.ts` and `human-input-wheel-typing.test.ts` all exist. |
| GREEN confirmed (tests pass) | ✅ | They pass in both quality runs and in coverage. |
| Triangulation adequate | ⚠️ | C2 is triangulated in unit tests (4 lags, a dropped tick, human mode, one read-back per scroll). No browser test fails without the fix (W11), and no test covers a failing or waiting read-back (C4, C2j). |
| Safety Net for modified files | ✅ | 47/47 (wheel), 20/20 and 7/7 (typing, lead bounds), 8/8, 12/12. |

**TDD Compliance**: 5/6 checks passed

### Test Layer Distribution (test files modified by the remediation)
| Layer | Tests | Files | Tools |
|-------|-------|-------|-------|
| Unit | 72 | 4 | vitest (`new Function` prelude loaders, virtual clock, fakes); plus the 5 regenerated goldens checked by `generate-script.test.ts` |
| Integration | 32 | 3 | vitest + headless Patchright Chromium |
| E2E | 0 | 0 | none touched |
| **Total** | **104** | **7** | |

### Changed File Coverage
| File | Line % | Branch % | Uncovered Lines | Rating |
|------|--------|----------|-----------------|--------|
| `wheel-prelude.ts`, `scroll-prelude.ts`, `typing-prelude.ts`, `wheel-plan-prelude.ts` | 100 | 100 | none | ➖ Not meaningful: each module exports a string, so V8 cannot measure the JavaScript inside. The loaders, the integration tests, the 42 mutants and the probes cover the runtime behavior. |

**Average changed-file coverage**: no measurable TypeScript module changed. The totals are unchanged: 98.15% statements, 94.83% branches, 98.37% functions, 98.99% lines.

### Assertion Quality
**Assertion quality**: ✅ All assertions verify real behavior.
- No tautologies.
- `expect(subject.reads).toStrictEqual([])` has a companion test that expects one read.
- The loop over `subject.timeouts` follows a non-empty `toStrictEqual(['read', 'fill'])`.
- The call-count checks (`finishes` between 2 and at most 2; one read) are the behavior under test: one re-apply, one read-back.

The recorded wheel guard in `I-WT` asserts real positions but passes without the fix (W11).

### Quality Metrics
**Linter**: ✅ No errors (`lint:strict`). The JavaScript held in preludes is not linted (W7).
**Type Checker**: ✅ No errors (node, in-page, tests).

### Issues Found

**CRITICAL**

- **C4. After a wheel, the read-back waits the strict element timeout for an element that went away, and delays every later step by up to 10 s.**
  - **Evidence:** in a generated script, the next markers came about 9.4 s and 8.6 s late in 4 of 4 runs when the page removed #deep on reaching 217. In the input rig (2 s timeout), the next marker came +1067 ms late; without the removal it was on time.
  - **Cause:** `readBack` → `positionOf(page, chain)` → `withSession({ page, chain })` without `lookupMs`, so the lookup uses `elementTimeoutMs` (`DEFAULT_WAIT_MS`, 10 000 ms).
  - **Breaks:** "Recorded-mode budget" and "Absolute-offset scheduling". Introduced by 6cc84e0.
  - **Fix direction:** bound the read-back lookup (`PROBE_TIMEOUT_MS` or a named constant). RED with a unit fake whose dispatch waits for its timeout, and an integration case whose list goes away once scrolled. Add a test that `readBack` rethrows on a replay failure (C2j).

**WARNING**

- **W10. A residual C2 window remains, with no miss measured.** A tick could still land after the read-back if the settle also ran out. Measured:
  - landing lag of the last tick after its call returned: max 18 ms idle, 64 ms with 60 ms long tasks, 158 ms with 150 ms long tasks;
  - time from the last landing to the read-back: at least 104 ms;
  - the settle saw the expected position in 170 of 170 ticking runs;
  - the read-back corrected 144 of 204 forced races with one re-apply each.

  An optional bounded loop would close the theoretical rest: read again one poll after a re-apply, at most two or three times.
- **W11. No committed browser test fails without the C2 fix.**
  - All 11 killed C2 mutants pass `human-input-wheel-typing.test.ts`, including the new recorded guard. Only the virtual-clock unit tests kill them.
  - The shadow-tree tests in `generated-script.test.ts` scroll at 200 ms, where the wheel no longer ticks (0 of 60 traced runs). So the "40 of 40 exact" loop in `apply-progress.md` did not exercise the wheel.
  - The same recording at 600 ms ticks in 77 of 80 runs and ends off by a tick in 20 of 33 ticking runs on 1a6c47a: it is a real (probabilistic) RED. Move the shadow-tree test, or add a recorded one with a few repetitions, so that C2 has a browser-level guard.
- **W12. A page that removes the scrolled element once it reaches its position now fails the step (from P4, not the remediation).**
  - When the wheel itself brings the element to its goal (human mode, or recorded mode when every tick fits), the page's handler removes it before the exact `scrollTo`. That strict call then fails after the element timeout. In the rig: `failed: locator.dispatchEvent: Timeout 2000ms exceeded`.
  - Before this change, the instant `scrollTo` ran first and the replay went on.
  - This is an owner decision: accept it as faithful to a real wheel, or treat a vanished element after a wheel that sent every tick as done.
- **W7 (carried over, accepted).** Prelude JavaScript is not lint-gated; `sendTicks` and `wheelOn` take five parameters.

**SUGGESTION**

- **S10.** `settleLimit` allows `now() + 2 × WHEEL_POLL_MS` when the ticks ran late, so the settle can run about 90 ms plus one read past the moment it starts, even when that moment is already past the deadline. The measured maximum was +12 ms, inside the 25 ms margin. Capping the allowance at `LEAD_END_MARGIN_MS` would keep the marker safe on slower pages.
- **S11.** Every recorded run that ticked dropped its last tick (77 of 77, 40 of 40, 17 of 17, 6 of 6). `fitWheel` fits the natural gaps, but a `mouse.wheel` call takes up to 68 ms idle and up to 83 ms on a busy page, so the ticks drift past `ticksEnd`. The result is exact (the `scrollTo` does the rest), but a recorded wheel never reaches its goal by itself. Budget a per-call cost in the fit. This was already seen in round 1.
- **S12.** Mutant C2e (no two-read allowance) survives. Add a unit case where the last tick returns after the deadline and the settle still reads twice.
- **S13.** When the expected position cannot be reached (a clamped target, or fractional offsets under zoom), the settle now waits until its limit: 400 ms in human mode, where the old settle stopped at the first stable pair. Consider also stopping when the position is stable and at the scroll end.

### Verdict
FAIL

All three gates exit 0 (quality twice), 40 of 42 mutants are killed, and both previous CRITICAL findings are fixed:
- C2: 0 off in 170 ticking traced runs and 204 forced races. The pre-fix control fails 20 of 33.
- C3: the focused-fill marker is at +1 to +3 ms.

The read-back added by the C2 fix introduces C4. A scrolled element that the page removes on reaching its position makes the read-back wait `elementTimeoutMs`, which pushes every later recorded step about 9 s past its offset. Route to sdd-apply with a bounded read-back lookup and RED tests for it, and preferably the browser-level C2 guard of W11.
