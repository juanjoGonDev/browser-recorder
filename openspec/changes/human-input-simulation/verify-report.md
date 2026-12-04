```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:57b9ed167b6107fa0330c7aeb157274b5b57935c47cf6a331e4a10bf3fcc8bf2
verdict: fail
blockers: 2
critical_findings: 2
requirements: 11/15
scenarios: 76/80
test_command: pnpm quality && pnpm test:coverage
test_exit_code: 0
test_output_hash: sha256:81c9637e0fecc730b02ea341595df92831549e2ac10180f90ddce94741887589
build_command: pnpm build
build_exit_code: 0
build_output_hash: sha256:d0adce0fcaca44b2bdd8c0f3b57eed849835e6b6205a3d7c02ee8e9c4bdbf392
```

## Verification Report

**Change**: human-input-simulation (re-verify after remediation)
**Version**: delta specs human-input-simulation (10 requirements, 51 scenarios) and script-generation (5 modified requirements, 29 scenarios): 15 requirements, 80 scenarios, counted from `specs/*/spec.md` at 1a6c47a. The remediation added three scenarios to "Recorded-mode budget".
**Mode**: Strict TDD
**Candidate**: branch `feat/certificate-vault` at 1a6c47a. Remediation commits: 9470dd7 (C1), f07d71e (pointer catch-up), 636d7ff (tests), 1a6c47a (docs).
**Isolation**: the gates ran in the main worktree, which ended clean (`git status --short` empty before this report). Every mutant, probe and stress run used scratch copies under `/private/tmp/claude-501/s/800133669248/scratchpad/hisv-reverify/` (kept on disk):
- `head`, `head2`: `git archive 1a6c47a` plus `node_modules`, for mutants (reverted with `git checkout` after each one).
- `flake-head`: 1a6c47a, for the flake probes; `base`: `git archive 4f03cde`, the tree before this change.
- `fixprobe`: 1a6c47a with one experimental edit of `finish` (re-apply), for the fix direction.
- `tools/`: the mutant catalogue and runner (`catalogue.mjs`, `run-mutants.mjs`), the probe tests (`shadow-flake.test.ts`, `wheel-order.test.ts`, `wheel-chain.test.ts`, `late-target.test.ts`, `late-target-focused.test.ts`) and the stress scripts (`with-stress.sh`, `stress-matrix.sh`). Results next to them: `mutants.tsv`, `mutantsB.tsv`, `shadow-flake.jsonl`, `wheel-order.jsonl`, `wheel-chain.jsonl`, `late-target.jsonl`, `late-target-focused.jsonl`, `real-test-runs.txt`, the gate logs and the scratch suite logs (`load-suite-*.log`).
**Evidence revision**: sha256 of the 1a6c47a commit id, the quality, coverage and build logs, both mutant tables, the probe results (`shadow-flake.jsonl`, `wheel-order.jsonl`, `wheel-chain.jsonl`, `late-target.jsonl`, `late-target-focused.jsonl`) and `real-test-runs.txt`. `test_output_hash` covers the quality log plus the coverage log.
**Persistence**: the validator is unavailable (gentle-ai 3.7.0 answers `unknown command "sdd-verify-validate"`). The report is persisted because the orchestrator asked for it explicitly, as in the previous run. The envelope counts were checked by hand against the specs.

### Previous run

Verdict FAIL at 1dd312a: 1 CRITICAL (C1, the wheel lead delayed a late scroll target's marker by about 0.8 s and a failure during it aborted 1.1 s late), 7 WARNING (W1 to W7) and 6 SUGGESTION (S1 to S6); 72 mutants, 59 killed. Status of those findings now:

| Finding | Status at 1a6c47a |
|---|---|
| C1 | Fixed for the wheel, pointer approach and typing click-in (late targets keep `::step` at +0 to +2 ms). Not fixed for a fill marked as already focused (C3). 14 of 15 C1 mutants are killed; C1m survives. |
| W1 | Resolved: M12a-f, M12h and M12j are killed. |
| W2 | Resolved: M10i, M10m, M08c and M13e are killed. |
| W3 | Resolved: M01 is now killed by the integration curve check too; the compression test exists (but see W9). |
| W4 | Resolved: the three PARTIAL scenarios have committed tests; S3c is killed. |
| W5 | Resolved by decision: design decision 18 and the spec record the attribution; three tests pin it. |
| W6 | Resolved: both specs describe the drag path. |
| W7 | Accepted follow-up (prelude JavaScript is not lint-gated). |
| S1 | Skipped with a reason. S2 to S6 applied (S6 partly, as recorded). |

### Completeness
| Metric | Value |
|--------|-------|
| Tasks total | 42 |
| Tasks complete | 42 |
| Tasks incomplete | 0 |

`tasks.md` has 42 checkboxes, all `[x]`: P0 to P7 (32) and Phase 8 (10). The Phase 8 tasks match the code: 8.1 in 9470dd7, 8.2 in f07d71e, 8.3 to 8.6 in 636d7ff, 8.7 to 8.9 in 1a6c47a, 8.10 confirmed by the gates below.

### Build & Tests Execution
**Build**: Passed. `pnpm build` exit 0.

**Tests**: Passed. `pnpm quality` exit 0 on the first run.
- typecheck (node, in-page, tests), `lint:strict`, `format:check`, `deadcode` and `deps:check` were clean.
- Vitest: 354 files passed, 2 skipped; 4016 tests passed, 7 skipped. The 7 skips are the opt-in suites (headed dialog 2, real keystore 1, real browser 4).

**Coverage**: `pnpm test:coverage` exit 0 (4016 passed): 98.15% statements, 94.83% branches, 98.37% functions, 98.99% lines. No threshold is configured.

**Flakes seen** (none in the three gate runs, which all passed on the first try):

| Where | Test | Result | Verdict |
|---|---|---|---|
| Scratch, 12 isolated runs of the shadow-tree tests at HEAD, idle | `generated-script.test.ts > scrolling > inside shadow trees > runs nothing in the main world…` | 1 of 12 failed: `expected [ +0, 317 ] to strictly equal [ +0, 217 ]` | Real ordering bug of this change (C2) |
| Scratch suite with a parallel probe | `human-input-pointer.test.ts > compresses an approach into a gap shorter than its natural time…` | `expected 37 to be less than 36`; isolated re-runs: 6/6 pass idle, 5/6 under 12 busy loops (`expected 50 to be less than 47`) | Load-sensitive assertion added by this change (W9) |
| Scratch suites | `production-services.test.ts > resolves the package…` | fails in every scratch copy (the folder is not named `browser-recorder`) | Artifact of the scratch copy |
| Two scratch suites at once | `e2e/server-trust/aia-chain-completion.test.ts` | `EADDRINUSE` on a fixed port | Artifact of running two suites at once |
| Two mutant runs at once (during C1c) | `settle-prelude.test.ts > waits for a pending request plus the quiet window` | failed once; isolated re-run 21/21 | Timing under load; not counted as a kill |

### Investigation of the suspected flake (focus 5)

**It reproduces, and it is an ordering bug of this change.** A wheel tick sent before the exact `scrollTo` can be applied after it, so the element ends one tick past the recorded position.

**Which test.** The brief names "restores the exact position of elements in open and nested shadow roots" (#box at 200 ms, #deep at 300 ms). In that recording #deep cannot get a wheel tick: its lead window is at most 75 ms (from the #box marker at 200 ms or later to the deadline at 275 ms), below the approach floor (60 ms) plus the time of its three ticks. In 113 traced runs of that recording, #deep never got a tick. The failure reproduces in its sibling in the same `describe`, "inside shadow trees > runs nothing in the main world…", which scrolls #deep alone at 200 ms and asserts `report.deep` first, with the same message. The apply notes most likely named the wrong test of the pair.

**Run counts.** "Ticked" means the wheel sent at least one tick (the plan does not fit every window; the stream is unseeded in these tests).

| Tree | Load | Real test file runs (both shadow-tree tests) | Traced probe, #deep alone: runs / ticked / off by a tick |
|---|---|---|---|
| 1a6c47a | idle | 12 runs, 1 failed (317) | 30 / 20 / 7 |
| 1a6c47a | 12 busy loops (`yes`) | 12 runs, 0 failed | 30 / 3 / 0 |
| 1a6c47a | a parallel unit + integration suite | (suite passed it) | 37 recorded of 40 / 9 / 4 |
| 4f03cde | idle | 12 runs, 0 failed | 30 / 0 / 0 |
| 4f03cde | 12 busy loops | 12 runs, 0 failed | 30 / 0 / 0 |
| 4f03cde | a parallel unit + integration suite | (suite passed it) | 37 recorded of 40 / 0 / 0 |

- At 1a6c47a every off-by-a-tick run ended at exactly `[0, 317]`: 11 of 32 ticking runs, and 0 of 65 runs without a tick.
- At 4f03cde there is no wheel, and 0 of 121 runs (97 traced plus 24 real) were off. It is not pre-existing.
- CPU stress makes it rarer, not more frequent: under load the lead window shrinks below what an approach plus ticks needs, so the wheel is skipped and only the exact `scrollTo` runs.

**Mechanism (from the traces).**
1. #deep at 200 ms to 217 px plans three ticks (100, 100, 17), fitted to end at the lead deadline (175 ms, `LEAD_END_MARGIN_MS` before the offset).
2. In all 32 ticking runs of the #deep-alone probe, only two ticks went out. The second `mouse.wheel` call took 20 to 52 ms to return, after the deadline in 31 of 32 runs (178 to 217 ms; the other returned at 173 ms). `sendTicks` then dropped the third tick, so the last tick sent was a full 100 px notch.
3. `settle` polls only while `now() < deadline` (`wheel-prelude.ts:71`), so it made one read and returned. The marker followed at once because the offset had already passed.
4. `finish` started the isolated-world `scrollTo(217)` 1 to 27 ms after that last wheel call returned. All 11 bad runs had gaps of 1 to 7 ms.
5. Chromium then applied the pending 100 px wheel scroll on top of the exact position.

**Browser-level confirmation** (`wheel-order.test.ts`: a lone `mouse.wheel(0, 100)` over #deep, then the runtime's `rt.scrollTo(page, [#deep], [0, 217])` after a delay):
- `mouse.wheel` returns in 2 to 3 ms, before the scroll it causes is applied (Playwright documents that wheel does not wait for scrolling).
- Unthrottled: 0 ms gap, 5 of 7 trials end at 317; 5 ms, 1 of 3; 10 ms or more, 0 of 32.
- With `Emulation.setCPUThrottlingRate` 4: 0 ms, 2 of 4; 10 ms, 1 of 4; 25 ms or more, 0 of 12.
- The race window grows with renderer load, and the runtime's gap is often only a few milliseconds.

**Does the code wait for the wheel to settle before the final `scrollTo`?**
- Recorded mode: in effect, no. The ticks are fitted so the last one is due at the deadline, and `settle` is bounded by the same deadline, so its loop never runs after an on-time or late last tick. The design's answer to open question 2 ("the exact finish does not depend on [the settle poll]") is contradicted by these runs.
- Human mode: `settle` polls every 30 ms and stops at the first unchanged pair of reads. By inference (not measured), a scroll that Chromium has not started yet also reads as unchanged, so this is no proof that the wheel is idle.
- `finish` applies `scrollTo` once and never reads the result back.

**Fix direction (validated in `fixprobe`).** An experimental `finish` that applies `scrollTo`, waits `2 × WHEEL_POLL_MS` and applies it again gave 30 of 30 exact runs, 21 of them with ticks (against 7 of 20 ticking runs off by a tick without it). A robust version:
- after the last tick, wait for scroll idle (for example `scrollend` on the target in the isolated world, or a stable position across two animation frames), bounded;
- in recorded mode, reserve that settle time inside the window instead of ending the ticks at the deadline;
- after `scrollTo`, read the position back in the isolated world and re-apply once if it differs;
- start with a RED test: the #deep-alone recording at 200 ms with a seed whose plan ticks, or a unit test whose fake wheel applies its delta after `scrollTo` resolves.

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

Every test named below passed in `pnpm quality` and `pnpm test:coverage`. A scenario is ❌ FAILING when a covering test failed in this run's repeated executions, and ⚠️ PARTIAL when the passing tests do not cover the whole THEN.

#### human-input-simulation (51 scenarios)

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Pointer approach | Click is preceded by a curved path | `U-pointer-path-prelude > is curved…`, `I-PTR > moves along a curve…` (now 10 px; kills M01) | ✅ COMPLIANT |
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
| Wheel scroll | Wheel reaches the position | `I-WT > scrolls an inner list exactly…` (human mode, seed 7), `U-wheel-plan-prelude` | ⚠️ PARTIAL: passes in human mode; in recorded mode a pending tick can land after the exact `scrollTo` (C2) |
| Wheel scroll | Non-wheel box finished by scrollTo | `I-WT > scrolls a box that takes no wheel…`, `U-wheel-prelude > stops after a few bursts that make no progress…` | ✅ COMPLIANT |
| Wheel scroll | No overshoot into outer scroller | `I-STR > wheels a list to its very end without scrolling the page behind it` | ✅ COMPLIANT |
| Wheel scroll | Bounded wait | `U-wheel-prelude > stops at its bound while the position keeps changing`, `> always ends with the exact scrollTo…` | ✅ COMPLIANT |
| Wheel scroll | Shadow root target | `I-WT > scrolls a list inside a shadow root exactly` passes; `I-GEN > inside shadow trees > runs nothing in the main world…` failed 1 of 12 runs (`[0, 317]`) | ❌ FAILING (intermittent, C2) |
| Key-by-key typing | One key event per character | `I-WT > types one key down and up per character…` | ✅ COMPLIANT |
| Key-by-key typing | Exact value with special characters | `I-WT > ends a multi-line value with quotes and a euro sign exactly`, `U-script-prelude-fill` | ✅ COMPLIANT |
| Key-by-key typing | Pauses after punctuation | `U-typing-rhythm-prelude > pauses longer after a space…`, `> pauses even longer after punctuation…` | ✅ COMPLIANT |
| Key-by-key typing | Click into the field first | `I-WT > clicks into a field that has no focus before typing` | ✅ COMPLIANT |
| Key-by-key typing | Skip the click after a click on the same target | `I-WT > skips the click into a field that a click just focused`, `U-input-context` | ✅ COMPLIANT |
| Key-by-key typing | Skip the click after Tab | `U-input-context > is true right after a Tab press`, `U-generate-script`, `U-typing-prelude` | ✅ COMPLIANT |
| Key-by-key typing | Fill fallback | `U-typing-prelude > fills with the value when the typed text differs`, `> recovers a field that dropped keys…` | ✅ COMPLIANT |
| Key-by-key typing | Password privacy | `I-STR > a typed secret > is in no evidence file and no output…`, `> is in no output when typing it fails…` (kills S3c), `I-WT > prints a typed secret nowhere` (exact lines), `U-script-prelude-fill` | ✅ COMPLIANT |
| Recorded-mode budget | Step stays on its offset | `I-PTR > lands each recorded step on its offset within the tolerance` | ✅ COMPLIANT |
| Recorded-mode budget | Late target | `I-LB > a late scroll / click / fill target > keeps the step marker on its offset` passes; a fill marked as already focused (`isFocused: true`) is not tested and printed its marker +537 to +543 ms late in 4 of 4 probe runs | ❌ FAILING (runtime probe, untested variant, C3) |
| Recorded-mode budget | Failure during a lead | `I-LB > … aborts the step at once…`, `I-WT > a block while typing in recorded mode…`, `U-*-prelude-failure`, `U-script-prelude-input > … blames the step it came from` | ✅ COMPLIANT |
| Recorded-mode budget | Compression of a pointer approach | `U-pointer-prelude > skips the moves it is already late for…`, `I-PTR > compresses an approach into a gap shorter…` | ✅ COMPLIANT (the integration check is load-sensitive, W9) |
| Recorded-mode budget | Compression | `U-typing-prelude > compresses the rhythm…`, `> ends the typing at the deadline…` | ✅ COMPLIANT |
| Recorded-mode budget | Fallback to the instant action | `U-typing-prelude > types nothing, clicks nothing…`, `U-script-prelude-fill` | ✅ COMPLIANT |
| Recorded-mode budget | Pointer fallback | `I-PTR > runs an instant action when the gap is too short for any motion` | ✅ COMPLIANT |
| Recorded-mode budget | Drag carry bounded by the next step | `U-input-prelude > bounds the carry by the next step…`, `> releases the button when the drop cannot be reached…` | ✅ COMPLIANT |
| Recorded-mode budget | Already late step | `I-PTR` instant-action test, `U-pointer-prelude > moves nothing when the deadline leaves no room…` | ✅ COMPLIANT |
| Human mode adds natural duration | Natural duration | `U-input-prelude > runs the lead in perform without a deadline in human mode…`, `U-pointer-prelude` | ✅ COMPLIANT |
| Human mode adds natural duration | Inter-step delay unchanged | `U-timing-prelude > keeps the seed-7 inter-step waits byte-identical…` | ✅ COMPLIANT |
| Determinism under seed | Same seed, same input | `I-PTR > gives the same pointer path twice for a seed…`, `U-typing-rhythm-prelude` | ✅ COMPLIANT |
| Determinism under seed | Different seed | `I-PTR` (same test, seed 8 differs) | ✅ COMPLIANT |
| Determinism under seed | Inter-step delays preserved | `U-timing-prelude` characterization | ✅ COMPLIANT |
| Determinism under seed | No seed | `U-timing-prelude` readSeed cases | ✅ COMPLIANT |
| No page-world code and no new dependency | No page code | `I-PTR > never enables Runtime or Console on the sessions it opens`, `I-PIN` | ✅ COMPLIANT |
| No page-world code and no new dependency | Imports unchanged | `U-generate-script > imports only patchright and node builtins in %s`; `package.json` and the lockfile unchanged since 4f03cde | ✅ COMPLIANT |
| No page-world code and no new dependency | Markers unchanged | `I-WT > keeps the markers the replay reads…` | ✅ COMPLIANT |
| No page-world code and no new dependency | Failure evidence unchanged | `block-detection > stops when a popup lands on a block page…`, `I-STR > a typed secret > is in no evidence file…` | ✅ COMPLIANT |
| No page-world code and no new dependency | Deterministic output | `U-render-input > is the same when run twice…`, golden byte tests | ✅ COMPLIANT |

#### script-generation (29 scenarios)

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Absolute-offset scheduling | Offset wait | `I-GEN > absorbs a slow step instead of shifting the steps after it` | ✅ COMPLIANT |
| Absolute-offset scheduling | Late step | `I-GEN` late-step cases | ✅ COMPLIANT |
| Absolute-offset scheduling | Pointer motion does not delay the step | `I-PTR > lands each recorded step on its offset…`, `I-LB` | ✅ COMPLIANT (the requirement itself is still broken by C3 for a focused fill) |
| Event-to-code mapping | Multi-tab | `U-generate-script` multi-tab golden and page2 cases | ✅ COMPLIANT |
| Event-to-code mapping | Unknown event type | `U-generate-script` unsupported type | ✅ COMPLIANT |
| Event-to-code mapping | Scroll inside a shadow root | `I-GEN > inside shadow trees` (1 of 12 file runs failed, `[0, 317]`), e2e `record-replay-roundtrip > replays scrolls inside shadow roots…` | ❌ FAILING (intermittent, C2) |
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

**Compliance summary**: 76/80 scenarios compliant, 1 partial, 3 failing. 11/15 requirements are complete:
- Wheel scroll: one partial and one failing scenario (C2).
- Event-to-code mapping (delta): the shadow-root scroll scenario fails intermittently (C2).
- Recorded-mode budget: the late-target scenario fails for a focused fill (C3).
- Absolute-offset scheduling (delta): its scenarios pass, but "MUST NOT delay any step past its offset" is broken by C3, as C1 broke it in the previous run.

### Focus 1: C1 for every lead

| Lead | Late target (recorded, offset 600 ms, target attached 1.5 s after load) | Failure during the lead |
|---|---|---|
| Wheel | Marker +0 to +2 ms (committed test and probe); the action after it scrolls the list to 400 | `I-LB` abort ≤ 150 ms; C1f, C1g and C1h are killed |
| Pointer approach (click, dblclick, check, hover, select, drag source) | Click marker +0 to +2 ms; the click lands after the marker | `I-LB` abort; `U-pointer-prelude-failure` |
| Typing click-in (fill without focus) | Marker +1 to +2 ms; the value is exact after the marker | `I-LB` abort; `U-typing-prelude-failure` |
| Typing clear (fill marked as already focused) | **Marker +537 to +543 ms in 4 of 4 probe runs** (C3) | guarded (`makePlan` races every lead) |
| Drag carry | Runs after the marker, bounded by the next offset (unchanged) | `U-input-prelude` |

**C3 (residual C1).** `clearField` computes one bound and spends it twice:

```js
const timeout = boundedMs(KEY_TIMEOUT_MS, deadline, now);
const text = await guard(locator.inputValue({ timeout }).catch(() => null));
if (text !== '') await guard(locator.fill('', { timeout }));
```

When the field is not there, `inputValue` waits until the deadline and returns `null`. Then `fill('')` waits the same amount again, so the lead overruns its deadline by up to `min(KEY_TIMEOUT_MS, window)` (1000 ms at most). This path is reached only when the click-in is skipped: a fill right after a click on the same field or after Tab (`isFocused: true`, decided at generation), whose field was re-rendered or detached. The committed late-fill test uses a fill without focus, whose click-in gives up at the deadline first, so mutant C1m (an unbounded clear) survives the whole suite.

### Mutation probes (scratch copies `head` and `head2`)

32 mutants: 31 killed, 1 survived. As before, the five goldens embed the prelude text, so golden failures are not counted as kills.

| Mutant | Change | Result (killing tests) |
|---|---|---|
| C1a | Wheel lead lookups take 10 s | Killed: `U-wheel-prelude` (2), `I-LB` scroll marker |
| C1b | Wheel probe falls back to the strict element timeout | Killed: `U-wheel-prelude` (2), `I-LB` scroll marker |
| C1c | `probeElement` ignores the lead bound | Killed: `U-scroll-prelude`, `I-LB` scroll marker |
| C1d | Frame lookups ignore the lead bound | Killed: `U-scroll-prelude > bounds the lookup of every frame host…` (unit only) |
| C1e | Wheel lead does not pass the bound to `withSession` | Killed: `U-wheel-prelude` (2) (unit only) |
| C1f | Wheel lead not raced | Killed: `U-wheel-prelude > ends the lead at once…` (unit only; the plan race still covers it at runtime) |
| C1g | Plan lead not raced | Killed: `U-input-prelude > ends a lead at once…` (unit only; the wheel race still covers it) |
| C1h | Neither race | Killed: unit (2) and `I-LB > … aborts the step at once…` |
| C1i | No skip below `MOVE_FLOOR_MS` | Killed: `U-wheel-prelude > looks up nothing when the window is below the floor…` |
| C1j | `boundedMs` ignores the deadline | Killed: unit (2), two `I-LB` marker tests |
| C1k | Pointer box lookup unbounded | Killed: `U-pointer-prelude`, two `I-LB` marker tests |
| C1l | Click-in uses the default timeout | Killed: `U-typing-prelude`, `I-LB` fill marker |
| C1m | Typing clear lookups unbounded | **Survived** (unit and `I-LB`). A focused-fill probe kills it (marker +1299 ms against +541 ms at HEAD) |
| C1n | Pointer trial unbounded | Killed: `U-pointer-prelude > does a trial…with the trial timeout` |
| C1o | Per-key timeout unbounded | Killed: `U-typing-prelude > passes the key timeout to every key call` |
| F1 | Catch-up also without a window (human mode) | Killed: `U-pointer-prelude > sends every move…when there is no window…`, `I-PTR > gives the same pointer path twice for a seed…` |
| F2 | Catch-up may skip the target move | Killed: `U-pointer-prelude > skips the moves…and still ends on the target` |
| F3 | No catch-up (before f07d71e) | Killed: `U-pointer-prelude`, `I-PTR > compresses an approach…` |
| M12a | Typing wait not guarded | Killed: `U-typing-prelude-failure` (the integration block test passes) |
| M12b | Move slice not guarded | Killed: `U-pointer-prelude-failure` |
| M12c | Wheel wait not guarded | Killed: `U-wheel-prelude-failure` |
| M12d | Settle poll not guarded | Killed: `U-wheel-prelude-failure` |
| M12e | Key call not guarded | Killed: `U-typing-prelude-failure` |
| M12f | Typing lead swallows the failure | Killed: `U-typing-prelude-failure` (5) |
| M12h | Lead before the document check | Killed: `U-script-prelude-input > does not start a lead on a page whose body is still being checked…` |
| M12j | Mouse move not guarded | Killed: `U-pointer-prelude-failure` |
| M10i | Wheel keeps going past the deadline | Killed: `U-wheel-prelude > stops sending ticks once they run past the deadline…` |
| M10m | `LEAD_END_MARGIN_MS = 0` | Killed: `U-script-prelude-input > hands the lead a deadline that ends the lead margin…` |
| M08c | An iframe is not a scroller | Killed: `I-PROBE` (2 frame tests) |
| M13e | Plan number taken at first draw | Killed: `U-input-prelude > keeps the number a plan got when it was made…` |
| M01 | Straight path | Killed: `U-pointer-path-prelude > is curved…` and now `I-PTR > moves along a curve…` |
| S3c | Typing error path writes the value to stderr | Killed: `I-STR > is in no output when typing it fails because the field went away` |

### Runtime probes (scratch copy `flake-head`, headless Chromium)

| Probe | Observed |
|---|---|
| Late targets, recorded, offset 600 ms (`late-target.test.ts`, 2 runs) | Scroll: marker +1/+2 ms, list at 400 after the marker. Click: marker +1/+2 ms, click registered. Fill: marker +1/+2 ms, value exact. |
| Late focused fill (`late-target-focused.test.ts`, 4 runs) | Marker +541, +543, +537, +543 ms; the value is exact after the marker. With C1m: +1299 ms. |
| Shadow-root flake (`shadow-flake.test.ts`) | See the investigation above: 11 of 97 runs at 1a6c47a with #deep alone ended at 317, all among runs that ticked; 0 of 97 at 4f03cde. |
| Wheel then exact `scrollTo` (`wheel-order.test.ts`) | 0 ms gap: off by a tick in 5 of 7 (2 of 4 at 4× CPU throttling); 10 ms or more: 0 of 32 unthrottled. |
| A late tick at the end of an inner list (`wheel-chain.test.ts`, 16 trials) | List at its end (1480), page at 0 in all trials: no chaining into the outer scroller seen. |
| Fix direction (`fixprobe`, `finish` re-applies after `2 × WHEEL_POLL_MS`) | 30 of 30 exact, 21 of them with ticks. |

### Focus 2: f07d71e (`runMoves` catch-up)

- **Recorded mode, inside a window:** `due = floor((now − startedAt) / stepMs)`, then `index = max(index + 1, min(due, last))`. A late call jumps to the move whose slice is current, never goes back, and `min(…, last)` keeps the last move. F2 and F3 are killed.
- **Human mode:** without a deadline, `isWindowed` is false and `due` is 0, so every move is sent in order. F1 is killed by the unit test and by the seed test.
- **Same path for a seed:** `planPath` and its draws are untouched; only the sending loop changed. `I-PTR` (seed 7 twice, seed 8 differs) passes.
- **The pointer ends at the target:** the unit test checks that the last move sent equals the stored pointer position (`fitted.target`). `stepMs` is at least `MOVE_FLOOR_MS / moves` (more than 0), so `due` is never `NaN`.
- **One weakness (W9):** the integration check `moves < roomy.moves` compares two recorded-mode runs, and both skip moves under load.

### Focus 4: W5 decision

- **Sound.** In recorded mode, step N's lead runs in the time the runtime used to spend waiting for N's offset. A failure in that window was attributed to step N−1 before this change. Printing `::step N` early would break the "never early" rule.
- **Pinned.** Three tests in `U-script-prelude-input`: `::error 0` with no `::step 1` in recorded mode, `::error -` for the first step, and `::error 1` in human mode, where the lead runs after the marker. Removing the lead guard (C1h) is caught.
- **Documented.** Design decision 18, the "Recorded-mode budget" requirement ("attributed to the previous step (to no step for the first one)") and the "Failure during a lead" scenario.
- **One nuance (S7).** The rationale "a failure that lands during step N's lead window comes from what the previous step started" is not always true. Step N's own click-in, keys or wheel can trigger the failing response. The rule is fine; the reason should say that the marker-never-early rule wins.

### Correctness (Static Evidence)
| Requirement | Status | Notes |
|---|---|---|
| Pointer approach | ✅ Implemented | Unchanged; f07d71e adds the windowed catch-up. |
| Per-page pointer position | ✅ Implemented | |
| Targets inside iframes | ✅ Implemented | |
| Moving or covered targets | ✅ Implemented | Covered-target strictness now tested. |
| Wheel scroll | ❌ Ordering bug | Ticks are fitted to end at the deadline, `settle` stops at the deadline, `finish` applies `scrollTo` once and never reads it back: a pending tick can land after it (C2). |
| Key-by-key typing | ✅ Implemented | |
| Recorded-mode budget | ❌ Broken for a focused fill | `clearField` spends one bound twice (C3). Wheel, pointer and click-in leads are bounded and raced. |
| Human mode adds natural duration | ✅ Implemented | |
| Determinism under seed | ✅ Implemented | |
| No page-world code and no new dependency | ✅ Implemented | The remediation only changes timeouts and races; no new protocol call. |
| Absolute-offset scheduling (delta) | ❌ Broken for a focused fill | Same as C3. |
| Event-to-code mapping (delta) | ❌ Shadow-root scroll not always exact | Same as C2; drag wording reconciled (W6). |
| Timing environment contract, Human timing mode, Best-effort hover (delta) | ✅ Implemented | |

### Coherence (Design)
| Decision | Followed? | Notes |
|---|---|---|
| 3 Failure signal | ✅ Yes | Every lead is raced in `makePlan`; inner waits stay guarded (M12 kills). |
| 8 Moving or covered targets | ✅ Yes | Box, trial and probe caps through `boundedMs`. |
| 11 Wheel run | ⚠️ Partly | "Scroll position polled… bounded", but in recorded mode the poll never runs after the last tick, and the exact finish is not verified (C2). Open question 2's answer ("the exact finish does not depend on [the settle poll]") is contradicted by the runs above. |
| 15 Recorded windows | ⚠️ Partly | A focused fill's clear overruns the window (C3). |
| 17 Layout and lint limits by convention | ⚠️ Partly | Accepted follow-up (W7); `withSession` now takes 4 parameters (S8). |
| 18 Failure attribution in a lead | ✅ Yes | Rationale wording, see S7. |
| 19 Lead lookups | ⚠️ Partly | "Every lookup a lead makes goes through `boundedMs`…": the clear's second call reuses a bound computed before the first wait (C3). The pointer catch-up matches the text. |

### Security
- No new domain, protocol call or page-world code in the remediation. `scroll-prelude.ts` only threads a timeout function, and the wheel probe still runs in the isolated world.
- Typed secrets: the new `I-STR` tests check the evidence HTML and the output of a failing replay, and the typing error path (S3c killed). `I-WT` now compares the exact non-marker lines.
- `package.json` and `pnpm-lock.yaml` are unchanged since 4f03cde; `dependencies` is still `patchright 1.63.0`.
- SECURITY.md now scopes "never printed" to the input runtime and points to the run log for engine errors, which matches the code.

### AGENTS.md compliance (remediation diff 1dd312a..1a6c47a)
- **Strict TDD:** RED evidence is recorded for 8.1 (+1022 ms, 1351 ms) and 8.2 (+183 ms), and the guard tests were written against mutants. Every named test file exists and passes.
- **Gates:** `lint:strict`, typecheck, `format:check`, `deadcode` and `deps:check` are clean. Test files stay under 800 lines (the largest touched, `input-prelude.test.ts`, has 598).
- **Lint limits:** the new prelude functions are short (`runMoves` 12 lines, wheel `lead` 10). `withSession(page, chain, run, lookupMs)` has 4 parameters, against the 3-parameter convention for prelude JavaScript, which is not lint-gated (S8, part of the accepted W7 follow-up).
- **Headless:** new tests launch `headless: true` through the rig. Evidence goes to `os.tmpdir()` folders that the test removes. No real profile or `recordings/` is touched.
- **Commits:** 9470dd7, f07d71e, 636d7ff and 1a6c47a are Conventional Commits in English, with no AI attribution and no `Co-Authored-By`.
- **No version bump:** consistent with tasks 7.3.

### TDD Compliance
| Check | Result | Details |
|-------|--------|---------|
| TDD Evidence reported | ✅ | "TDD Cycle Evidence (Phase 8)" table in apply-progress (8.1 to 8.6; 8.7 to 8.10 are docs and gates). |
| All tasks have tests | ✅ | 8.1 to 8.6 name their test files. |
| RED confirmed (tests exist) | ✅ | All named files exist: `human-input-lead-bounds`, `human-input-strictness`, the three `*-prelude-failure` files, `script-prelude-input` and `failure-signal.ts`. |
| GREEN confirmed (tests pass) | ✅ | Pass in `pnpm quality` and `pnpm test:coverage`. |
| Triangulation adequate | ⚠️ | No focused fill in the late-target suite (C1m survives, C3). The wheel exactness tests run only in human mode with seed 7, never with a recorded window cut by the deadline (C2). |
| Safety Net for modified files | ✅ | 565/565 unit before 8.1; 23/23 before 8.2. |

**TDD Compliance**: 5/6 checks passed

### Test Layer Distribution (test files created or modified by the remediation)
| Layer | Tests | Files | Tools |
|-------|-------|-------|-------|
| Unit | 135 | 9 | vitest (`new Function` prelude loaders, fakes, `failure-signal.ts`) |
| Integration | 46 | 5 | vitest + headless Patchright Chromium |
| E2E | 3 | 1 | vitest + the composed app (`managed-profile-roundtrip`) |
| **Total** | **184** | **15** | |

### Changed File Coverage
| File | Line % | Branch % | Uncovered Lines | Rating |
|------|--------|----------|-----------------|--------|
| `scroll-prelude.ts`, `wheel-prelude.ts`, `input-prelude.ts`, `pointer-prelude.ts` | 100 | 100 | none | ➖ Not meaningful: each module exports a string, so V8 cannot measure the JavaScript inside. Runtime behavior is covered by the loaders, the integration tests and the mutants above. |

**Average changed-file coverage**: no measurable TypeScript module changed in the remediation. Totals are unchanged at 98.15% statements, 94.83% branches, 98.37% functions and 98.99% lines.

### Assertion Quality
| File | Line | Assertion | Issue | Severity |
|------|------|-----------|-------|----------|
| `tests/integration/script-generation/human-input-pointer.test.ts` | 237 | `expect(moves).toBeLessThan(roomy.moves)` | Both runs are recorded mode, so the "roomy" baseline also skips moves under load. It failed in a scratch suite (37 vs 36) and in 1 of 6 runs under busy loops (50 vs 47). | WARNING |
| `tests/integration/script-generation/human-input-lead-bounds.test.ts` | 61-63 | marker within `[0, 100]` only | The late-target scenario also requires the strict action to wait for the target after the marker; nothing asserts the scroll, click or value. No focused fill. | WARNING |

**Assertion quality**: 0 CRITICAL, 2 WARNING. No tautologies; loops over files and fractions are preceded by non-empty checks.

### Quality Metrics
**Linter**: ✅ No errors (`lint:strict`). The JavaScript held in preludes is not linted (W7).
**Type Checker**: ✅ No errors (node, in-page, tests).

### Issues Found

**CRITICAL**

- **C2. A wheel tick can land after the exact `scrollTo`, so a scrolled element ends one tick past its recorded position.**
  - **Evidence:**
    - `generated-script.test.ts > scrolling > inside shadow trees > runs nothing in the main world…` failed 1 of 12 isolated runs at 1a6c47a with `expected [ +0, 317 ] to strictly equal [ +0, 217 ]`.
    - The traced probe of the same recording ended at 317 in 11 of 97 runs. All 11 were among the 32 runs that sent ticks: the third tick was dropped at the deadline, and `scrollTo` started 1 to 7 ms after the last wheel call returned.
    - At 4f03cde: 0 of 121 runs.
    - Browser level: a lone `mouse.wheel` followed by `scrollTo` within 0 to 5 ms ends off by a tick in 6 of 10 trials.
  - **Cause:**
    - In recorded mode the ticks end at the deadline, and `settle` only polls while `now() < deadline` (`wheel-prelude.ts:71`), so nothing waits for the last tick to be applied.
    - `mouse.wheel` returns before Chromium applies the scroll.
    - `finish` applies `scrollTo` once and never reads it back.
    - It is not pre-existing: 4f03cde has no wheel. CPU stress makes it rarer, because the wheel is then skipped.
  - **Breaks:** "Wheel scroll" ("In every case… the element ends at exactly the recorded position"; scenarios "Wheel reaches the position" and "Shadow root target") and script-generation "Scroll inside a shadow root". It also makes `pnpm quality` flaky.
  - **Fix direction:**
    - After the last tick, wait for scroll idle (for example `scrollend` on the target in the isolated world, or a position stable across two animation frames), bounded, and reserve that time inside the recorded window.
    - Then `scrollTo`, read the position back and re-apply once if it differs. A re-apply experiment gave 30 of 30 exact runs.
    - Start with a RED test: the #deep-alone recording with a seed whose plan ticks, or a unit fake whose wheel delta lands after `scrollTo`.
    - Correct design decision 11 and open question 2.
- **C3. C1 is not fixed for a fill marked as already focused: its clear can delay the marker by up to `KEY_TIMEOUT_MS`.**
  - **Evidence:** a recorded fill with `{ isFocused: true }` on a field attached 1.5 s after load printed `::step` +537 to +543 ms after its 600 ms offset in 4 of 4 runs (scroll, click and unfocused fill: +0 to +2 ms). Mutant C1m (clear unbounded) survives the suite.
  - **Cause:** `clearField` computes `boundedMs(KEY_TIMEOUT_MS, deadline, now)` once, waits up to it in `inputValue`, then again in `fill('')`.
  - **Breaks:**
    - "Recorded-mode budget": "every lookup a lead makes… MUST be bounded by what is left before the lead's deadline… ±100 ms" (scenario "Late target").
    - script-generation "Absolute-offset scheduling".
    - Design decision 19.
  - **Fix direction:** compute the bound right before each call, or skip `fill('')` when `inputValue` failed (an unreadable field is left to the closing `fill` after the marker), and stop the lead once the deadline has passed. RED: add a focused fill to `human-input-lead-bounds.test.ts`; it fails today at about +540 ms and kills C1m.

**WARNING**

- **W8. The late-target tests check only the marker.** The spec also requires the strict action to wait for the target after the marker. The probe shows it does (list at 400, click registered, value exact), but no committed test would catch a regression there, and there is no focused-fill case (see C3).
- **W9. The pointer compression check is load-sensitive.** `expect(moves).toBeLessThan(roomy.moves)` compares two recorded-mode runs that both skip moves when calls are slow. It failed in a scratch suite (37 vs 36) and in 1 of 6 runs under busy loops (50 vs 47). Compare against the planned move count, or a human-mode baseline with the same seed.
- **W7 (carried over, accepted).** Prelude JavaScript is not lint-gated.

**SUGGESTION**

- **S7.** Design decision 18's rationale says a failure during step N's lead "comes from what the previous step started". Step N's own click-in, keys or wheel can trigger it too. Keep the rule, but give the marker-never-early rule as the reason.
- **S8.** `withSession(page, chain, run, lookupMs)` adds a fourth parameter to prelude JavaScript; add it to the W7 follow-up list, or pass an options object.
- **S9.** The flake is recorded only in the Engram apply-progress, not in `apply-progress.md`. It names "restores the exact position…", but that test cannot wheel #deep (113 traced runs, no #deep tick); the failing test is its sibling "inside shadow trees > runs nothing in the main world…".
- **Flakes seen, no action:** the `settle-prelude` timing test that failed once under two mutant runs passed its isolated re-run, and the scratch-only failures are artifacts of the scratch copies (see "Flakes seen" above).

### Verdict
FAIL

All three gates exit 0, 31 of 32 mutants are killed, and C1 is fixed for the wheel, pointer and click-in leads. Two spec MUSTs are still broken:
- A pending wheel tick can leave a scrolled element one tick off (C2). It reproduces in the existing suite and is new in this change.
- A focused fill's clear delays its marker by about 540 ms when the field is missing (C3).

Route to sdd-apply with RED tests for both.
