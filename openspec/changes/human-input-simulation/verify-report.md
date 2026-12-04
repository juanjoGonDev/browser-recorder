```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:3a42188ff389153807080cfa67fc17010eb6d76c14b7d463944f25083efa2023
verdict: fail
blockers: 1
critical_findings: 1
requirements: 10/15
scenarios: 74/77
test_command: pnpm quality && pnpm test:coverage
test_exit_code: 0
test_output_hash: sha256:b4aec9a51bdd53549979102b219e44ea9e1b1da2aa991f3df74074c093901f0d
build_command: pnpm build
build_exit_code: 0
build_output_hash: sha256:d0adce0fcaca44b2bdd8c0f3b57eed849835e6b6205a3d7c02ee8e9c4bdbf392
```

## Verification Report

**Change**: human-input-simulation
**Version**: delta specs: human-input-simulation (new, 10 requirements, 48 scenarios) and script-generation (5 modified requirements, 29 scenarios). 15 requirements, 77 scenarios, counted from `specs/*/spec.md`.
**Mode**: Strict TDD
**Candidate**: branch `feat/certificate-vault` at 1dd312a, a merge of the human-input-simulation commits 3f194b1..5ecaa0f with the replay-run-log verify fixes (b8ed6ab). `git show --cc 1dd312a` has no conflict hunks: the merge is a clean union.
**Isolation**: the gates ran in the main worktree. Every mutation probe and runtime probe ran on a scratch copy made with `git archive 1dd312a` plus a copy of `node_modules`. The scratch copy was restored with `git checkout` after each mutant. The main worktree was never edited and `git status --short` was empty at the end, apart from this report.
**Evidence revision**: sha256 of the 1dd312a commit id, the quality log, the coverage log, the build log, both mutation result tables, both probe logs and the probe summary. `test_output_hash` covers the quality log plus the coverage log.
**Persistence**: the validator is unavailable (gentle-ai 3.7.0 answers `unknown command "sdd-verify-validate"`). The report is persisted because the orchestrator asked for it explicitly, as in earlier runs. The envelope counts were checked by hand against the specs.

### Completeness
| Metric | Value |
|--------|-------|
| Tasks total | 32 |
| Tasks complete | 32 |
| Tasks incomplete | 0 |

`tasks.md` has 32 checkboxes, all `[x]`: P0 has 4, P1 4, P2 2, P3 4, P4 6, P5 3, P6 5 and P7 4. The orchestrator brief says 31 tasks; the file says 32.

### Build & Tests Execution
**Build**: Passed. `pnpm build` exit 0.

**Tests**: Passed. `pnpm quality` exit 0 on the first run.
- typecheck (node, in-page, tests), `lint:strict`, `format:check` and `deadcode` (knip) were all clean.
- `deps:check`: no violations (369 modules / 1096 deps; tests 779 / 3107).
- Vitest: 348 files passed, 2 skipped; 3963 tests passed, 7 skipped.
- The 7 skips are the opt-in suites only: headed dialog (2), real keystore (1) and real browser (4).
- Nothing failed under load. `evidence-capture` and the drift tests passed in both full runs, so no isolated re-run was needed.

**Coverage**: `pnpm test:coverage` exit 0 (3963 passed): 98.15% statements, 94.83% branches, 98.37% functions, 98.99% lines. No threshold is configured.

### Spec Compliance Matrix

Abbreviations:
- `I-PTR`: `tests/integration/script-generation/human-input-pointer.test.ts`
- `I-WT`: `.../human-input-wheel-typing.test.ts`
- `I-PIN`: `.../input-protocol-pins.test.ts`
- `I-PROBE`: `.../wheel-probe.test.ts`
- `I-GEN`: `.../generated-script.test.ts`
- `U-*`: `tests/unit/script-generation/*.test.ts`

#### human-input-simulation

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Pointer approach | Click is preceded by a curved path | `U-pointer-path-prelude > is curved…`, `I-PTR > moves along a curve…` | ✅ COMPLIANT (W3: the integration bend check alone does not prove curvature) |
| Pointer approach | Dblclick, hover and check | `I-PTR > hovers the menu…and a dblclick lands too`, `I-PTR > checks a box…`, `U-input-prelude > double clicks at the position…`, `> sets the checkbox at the position…` | ✅ COMPLIANT |
| Pointer approach | Drag approaches and carries | `I-PTR > holds the button while the drag carries…`, `> drops an element on an HTML5 drop zone`, `U-input-prelude > approaches the source, then holds the button…` | ✅ COMPLIANT |
| Pointer approach | Select-option approach only | `I-PTR > checks a box and picks an option without a button event` | ✅ COMPLIANT |
| Pointer approach | Short move uses a short path | `U-pointer-path-prelude > gets more steps for a longer distance…` | ✅ COMPLIANT |
| Pointer approach | Inner point | `U-pointer-path-prelude > is strictly inside the box…`, `> is not the centre by default…` | ✅ COMPLIANT |
| Per-page pointer position | Second step starts where the first ended | `I-PTR > starts the second approach where the first one ended`, `U-pointer-prelude > starts the next approach where the last one ended` | ✅ COMPLIANT |
| Per-page pointer position | First move | `U-pointer-path-prelude > starts from the given point and from a visible random one…` | ✅ COMPLIANT |
| Per-page pointer position | Pages are independent | `U-pointer-prelude > does not carry over to a new page…` | ✅ COMPLIANT |
| Per-page pointer position | Viewport size is null | `I-PIN > reads the visible area with viewport null…` (the exact call `readVisible` makes) | ✅ COMPLIANT |
| Per-page pointer position | Metrics unreadable | `U-pointer-prelude > does not move when the layout metrics cannot be read…` | ✅ COMPLIANT |
| Targets inside iframes | Click inside an iframe | `I-PTR > clicks inside an iframe where the approach ended` | ✅ COMPLIANT |
| Targets inside iframes | Frame and main frame share the pointer | `U-pointer-prelude > is shared by two locators of one page…` | ✅ COMPLIANT |
| Moving or covered targets | Target moved during the approach | `U-pointer-prelude > gives no position when the point is outside the fresh box…`, `U-input-prelude > clicks as it always did…` | ✅ COMPLIANT |
| Moving or covered targets | Target still in place | `U-pointer-prelude > does a trial at the position inside the fresh box…`, `I-PTR` iframe test (last move = press point) | ✅ COMPLIANT |
| Moving or covered targets | Covered target keeps strict failure | `U-pointer-prelude > gives no position when the trial fails…` + plain action; no committed runtime test of a covered click (the existing strict test uses a missing element) | ⚠️ PARTIAL (runtime probe confirmed it) |
| Moving or covered targets | Unmeasurable target | `U-pointer-prelude > does not move when the box cannot be measured`, `I-GEN > keeps a click on a missing element strict…` | ✅ COMPLIANT |
| Moving or covered targets | Motion error is swallowed | `U-pointer-prelude > answers with no position when a move throws…`, `U-input-prelude > swallows an error of the approach…` | ✅ COMPLIANT |
| Wheel scroll | Wheel reaches the position | `I-WT > scrolls an inner list exactly…`, `U-wheel-plan-prelude > spaces ticks inside a burst…` | ✅ COMPLIANT |
| Wheel scroll | Non-wheel box finished by scrollTo | `I-WT > scrolls a box that takes no wheel…`, `U-wheel-prelude > stops after a few bursts that make no progress…` | ✅ COMPLIANT |
| Wheel scroll | No overshoot into outer scroller | `I-WT > scrolls an inner list exactly and leaves the page where it was` (target 517 of 1480, far from the end), `U-wheel-plan-prelude > never exceed what is left…` | ⚠️ PARTIAL (the end-of-scroller case is untested; the probe confirmed it) |
| Wheel scroll | Bounded wait | `U-wheel-prelude > stops at its bound while the position keeps changing`, `> always ends with the exact scrollTo…` | ✅ COMPLIANT |
| Wheel scroll | Shadow root target | `I-WT > scrolls a list inside a shadow root exactly`, e2e `record-replay-roundtrip > replays scrolls inside shadow roots…` (no spy call, no new global) | ✅ COMPLIANT |
| Key-by-key typing | One key event per character | `I-WT > types one key down and up per character…`, `U-script-prelude-fill > types a recorded fill key by key when the step has the time` | ✅ COMPLIANT |
| Key-by-key typing | Exact value with special characters | `I-WT > ends a multi-line value with quotes and a euro sign exactly`, `U-script-prelude-fill > types a value with quotes, a newline and a euro sign…` | ✅ COMPLIANT |
| Key-by-key typing | Pauses after punctuation | `U-typing-rhythm-prelude > pauses longer after a space…`, `> pauses even longer after punctuation…` | ✅ COMPLIANT |
| Key-by-key typing | Click into the field first | `I-WT > clicks into a field that has no focus before typing` | ✅ COMPLIANT |
| Key-by-key typing | Skip the click after a click on the same target | `I-WT > skips the click into a field that a click just focused`, `U-input-context` | ✅ COMPLIANT |
| Key-by-key typing | Skip the click after Tab | `U-input-context > is true right after a Tab press`, `U-generate-script > marks a fill after a click on the same field as already focused` (2 marks), `U-typing-prelude > does not click in when the field already has focus…` | ✅ COMPLIANT |
| Key-by-key typing | Fill fallback | `U-typing-prelude > fills with the value when the typed text differs`, `> recovers a field that dropped keys…`, `U-script-prelude-fill > reconciles…` | ✅ COMPLIANT |
| Key-by-key typing | Password privacy | `I-WT > prints a typed secret nowhere`, `U-script-prelude-fill > prints a sensitive value nowhere`, e2e `cli-replay-run-log > never writes a typed secret…` (passing replay); no failing replay with a typed secret checks the evidence files, and the typing error path is unpinned (S3c) | ⚠️ PARTIAL |
| Recorded-mode budget | Step stays on its offset | `I-PTR > lands each recorded step on its offset within the tolerance` | ✅ COMPLIANT (but C1 breaks the requirement for a late scroll target) |
| Recorded-mode budget | Compression | `U-typing-prelude > compresses the rhythm…`, `> ends the typing at the deadline…` | ✅ COMPLIANT |
| Recorded-mode budget | Fallback to the instant action | `U-typing-prelude > types nothing, clicks nothing and leaves the field to the fill…`, `U-script-prelude-fill > only fills the value when the step has no time…` | ✅ COMPLIANT |
| Recorded-mode budget | Pointer fallback | `I-PTR > runs an instant action when the gap is too short for any motion` | ✅ COMPLIANT |
| Recorded-mode budget | Drag carry bounded by the next step | `U-input-prelude > bounds the carry by the next step…`, `> releases the button when the drop cannot be reached…` | ✅ COMPLIANT |
| Recorded-mode budget | Already late step | `I-PTR` instant-action test (offset 40, already late after `goto`), `U-pointer-prelude > moves nothing when the deadline leaves no room…` | ✅ COMPLIANT |
| Human mode adds natural duration | Natural duration | `U-input-prelude > runs the lead in perform without a deadline in human mode…`, `U-pointer-prelude > spends the natural duration…` | ✅ COMPLIANT |
| Human mode adds natural duration | Inter-step delay unchanged | `U-timing-prelude > keeps the seed-7 inter-step waits byte-identical…`, `U-script-prelude` human tests | ✅ COMPLIANT |
| Determinism under seed | Same seed, same input | `I-PTR > gives the same pointer path twice for a seed…`, `U-typing-rhythm-prelude > is the same for the same values…` | ✅ COMPLIANT |
| Determinism under seed | Different seed | `I-PTR` (same test, seed 8 differs) | ✅ COMPLIANT |
| Determinism under seed | Inter-step delays preserved | `U-timing-prelude` characterization (recomputed independently from 4f03cde: identical) | ✅ COMPLIANT |
| Determinism under seed | No seed | `U-timing-prelude` readSeed cases | ✅ COMPLIANT |
| No page-world code and no new dependency | No page code | `I-PTR > never enables Runtime or Console on the sessions it opens`, `I-PIN`, e2e shadow scroll (no spy call, no new global) | ✅ COMPLIANT |
| No page-world code and no new dependency | Imports unchanged | `U-generate-script > imports only patchright and node builtins in %s`; `package.json` and the lockfile are unchanged since 4f03cde | ✅ COMPLIANT |
| No page-world code and no new dependency | Markers unchanged | `I-WT > keeps the markers the replay reads…` | ✅ COMPLIANT |
| No page-world code and no new dependency | Failure evidence unchanged | `block-detection > stops when a popup lands on a block page and keeps evidence of both tabs` (click with approach, then a block; evidence of both tabs) | ✅ COMPLIANT |
| No page-world code and no new dependency | Deterministic output | `U-render-input > is the same when run twice…`, golden byte tests | ✅ COMPLIANT |

#### script-generation (delta)

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Absolute-offset scheduling | Offset wait | `I-GEN > absorbs a slow step instead of shifting the steps after it` | ✅ COMPLIANT |
| Absolute-offset scheduling | Late step | `I-GEN` late-step cases | ✅ COMPLIANT |
| Absolute-offset scheduling | Pointer motion does not delay the step | `I-PTR > lands each recorded step on its offset…` | ✅ COMPLIANT (C1 breaks the requirement for scroll) |
| Event-to-code mapping | Multi-tab | `U-generate-script` multi-tab golden and page2 cases | ✅ COMPLIANT |
| Event-to-code mapping | Unknown event type | `U-generate-script` unsupported type | ✅ COMPLIANT |
| Event-to-code mapping | Scroll inside a shadow root | `I-WT` shadow list, e2e shadow scroll | ✅ COMPLIANT |
| Event-to-code mapping | Same-URL reload awaited | `I-GEN` navigation cases (clicks now go through plans) | ✅ COMPLIANT |
| Event-to-code mapping | Cross-URL navigation awaited | `I-GEN` | ✅ COMPLIANT |
| Event-to-code mapping | Earlier navigation never satisfies | `I-GEN`, `U-settle-prelude` | ✅ COMPLIANT |
| Event-to-code mapping | Navigation armed before the action | `I-GEN`, `U-settle-prelude` | ✅ COMPLIANT |
| Event-to-code mapping | Missing navigation | `I-GEN`, `U-settle-prelude` | ✅ COMPLIANT |
| Event-to-code mapping | Click navigation still armed with motion | `U-settle-prelude > arms an input step only when its action runs, after the approach` | ✅ COMPLIANT |
| Event-to-code mapping | Passive plans never arm | `U-settle-prelude > never arms a passive input step` | ✅ COMPLIANT |
| Event-to-code mapping | Click-into-field decided at generation | `U-generate-script > marks a fill after a click on the same field as already focused`, `U-render-input > is the same when run twice` | ✅ COMPLIANT |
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
| Best-effort hover | Hover moves first | `I-PTR > hovers the menu through real mouse moves…` ("enter" after more than 5 moves) | ✅ COMPLIANT |

**Compliance summary**: 74/77 scenarios compliant, 3 partial. 10/15 requirements are complete:
- Three are incomplete because of a partial scenario: moving/covered targets, wheel scroll and key-by-key typing.
- Two are incomplete because of C1: recorded-mode budget and absolute-offset scheduling.

### Mutation probes (scratch copy)

72 mutants were run: 59 killed and 13 survived. The five goldens embed the prelude text, so they fail for any prelude edit. They were not counted as kills; only behavioral test failures count.

| Area (orchestrator check) | Mutants | Result |
|---|---|---|
| Curved path | M01 control spread 0 | Killed by `U-pointer-path > is curved`. It survives `I-PTR > moves along a curve` (W3). |
| Easing | M02a linear ease, M02b linear arc sampling | Both killed. M02b dies only through the "first move within 5 px" checks of `U-pointer-prelude` (S5). |
| Inner point | M03a centre, M03b no inset | Both killed. |
| Per-page last point | M04a always fresh start, M04b shared across pages | Both killed. M04a is also killed by `I-PTR`. |
| Visible area / no motion on failure | M05a default area on failure, M05b no clamp, M05c first point off-screen | All killed. |
| Re-measure, position only if inside | M06a keep position outside the box, M06b keep position after a failed trial, M06c no re-measure, M06d click ignores the point | All killed. |
| Wheel deltas sum, `scrollTo` finish | M07a short ticks, M07b no finish, M07c ignores the current position, M07d last tick past the remainder | All killed. M07b is also killed by `I-WT`. |
| Wheel-point qualification | M08a every candidate clear, M08b inner scrollers ignored | Both killed by `I-PROBE`. |
| Wheel-point qualification | M08c an iframe is not a scroller | Survived (W2). |
| Typing key by key / fallback / no click-in | M09a–M09h | All 8 killed, at both unit and integration level where run. |
| Recorded windows, compression, instant fallback | M10a–M10h, M10j–M10l | 11 killed. M10a (lead deadline 200 ms past the offset) survives the drift test (W3). |
| Recorded windows, compression, instant fallback | M10i, M10m | Survived: the wheel's stop at a late deadline and `LEAD_END_MARGIN_MS = 0` (W2). |
| Drag carry bounded, release in `finally` | M11a–M11d | All 4 killed. |
| Waits race the failure signal | M12g, M12i | Killed. |
| Waits race the failure signal | M12a typing wait, M12b move slice, M12c wheel wait, M12d settle poll, M12e key call, M12f typing lead swallows, M12h lead before the document check, M12j mouse move | All 8 survived (W1). |
| Separate seeded streams | M13a, M13b, M13c, M13d, M13f | All killed (M13f also by `I-PTR`). |
| Separate seeded streams | M13e ordinal taken at first draw | Survived. It is near-equivalent in generated scripts (W2). |
| Scroll and hover never arm | M14a, M14b | Both killed. |
| Security: `Runtime.enable` | S1 | Killed by `I-PTR > never enables Runtime or Console`. |
| Security: value printed | S3a whole value, S3b one key per line | Both killed by `U-script-prelude-fill` (exact stdout). S3b survives `I-WT` and the e2e run-log test, whose checks match a substring. |
| Security: value printed | S3c value written to stderr on the typing error path | Survived (W4). |
| e2e `settledStates` filter soundness | R1 the closing fill always runs | Killed by e2e `record-replay-roundtrip` (duplicate whole-name state), so the filter still catches a redundant fill. It survives the managed-profile legacy test (S6). |
| Merged failure-line cap | R3a no cap, R3b keep the call log | Both killed by `replay-failure-frame.test.ts`. |
| Merged block detection | R3c act before the document check | Killed by `U-script-prelude-failure`. |

### Runtime probes (real headless Chromium, scratch copy)

| Probe | Observed |
|---|---|
| Failure during typing, human mode | Aborted 1 ms after the failure; 11 keys before it, 0 after. |
| Failure during typing, recorded mode (lead before the marker) | Aborted 1 ms after the failure; 23 keys before it, 0 after; no `::step`; `::error - "Blocked by probe"`. |
| Pointer steps at 1800 / 2300 / 2340 / 2900 ms (compressed and instant gaps) | Drift +1 / +1 / +14 / +2 ms. 26 moves in the 500 ms gap; 1 move (the action's own) in the 40 ms gap. |
| Recorded fill, gap shorter than the natural rhythm, then a gap below the floor | Drift +1 / +1 / +1 ms. First fill: 10 keys, then the closing fill, value exact. Second fill: 0 keys, value exact. |
| Covered click (`#covered` under `#cover`) | 57 approach moves, the trial fails, then the plain click fails strictly: `locator.click: Timeout 3000ms exceeded.` |
| Wheel to the very end of an inner list (1480) | List at 1480, window `[0, 0]`, 15 wheel events. |
| Scroll target attached about 0.8 s after its offset (recorded, offset 1200) | **Wheel plan: marker +824 / +826 / +826 ms.** Plain `scrollTo` (the pre-change path): +3 / +2 / +3 ms. Click plan on a late target: +2 / +2 / +2 ms. |
| Failure while the wheel lead waits for that late target | `::error` printed at once, but the step only aborted **1108 ms** after the failure. The probe harness passes no `close`; a real replay closes the browser after evidence capture, which can end the wait sooner. |
| Seed-7 waits recomputed with the 4f03cde timing prelude | `[257,290,885,705,589]`, and after a 4-code-point fill `[589,513,553]`: identical to the characterization. |

### Correctness (Static Evidence)
| Requirement | Status | Notes |
|---|---|---|
| Pointer approach | ✅ Implemented | Bezier with eased arc-length sampling, Fitts duration, inner point and overshoot clipped to the inset box. Drag deviates from "same call" (W6). |
| Per-page pointer position | ✅ Implemented | `Map<Page, point>`; `Page.getLayoutMetrics` through a per-call session, detached in `finally`; no motion when it fails. |
| Targets inside iframes | ✅ Implemented | `boundingBox` is in main-frame coordinates; the state is keyed by `locator.page()`. |
| Moving or covered targets | ✅ Implemented | Re-measure, `isWithin` minus `EDGE_GUARD_PX`, trial at the position, otherwise the plain call. |
| Wheel scroll | ✅ Implemented | Isolated-world probe, remainder-exact ticks, stall rule, bounded settle poll, `scrollTo` always closes. |
| Key-by-key typing | ✅ Implemented | Click-in unless focused (decided at generation), clear only when not empty, bounded keys, closing `fill` on mismatch. |
| Recorded-mode budget | ❌ Broken for scroll | The wheel lead reaches the element through `framesOf` and `probeElement` with the 10 s `elementTimeoutMs`. That wait is bounded by neither the deadline nor the failure signal, and it runs before the marker (C1). `PROBE_TIMEOUT_MS` is defined and never used. |
| Human mode adds natural duration | ✅ Implemented | The lead runs in `perform` with no deadline; `beforeStep` is unchanged. |
| Determinism under seed | ✅ Implemented | `deriveSeed` (fmix32) per ordinal and purpose; legacy draws are advanced in `perform` of a human fill. |
| No page-world code and no new dependency | ✅ Implemented | The new protocol call is `Page.getLayoutMetrics` only. Wheel reads use the existing isolated world. No `evaluate`, `addInitScript` or `expose*` call. Imports: `patchright` and `node:` builtins. |
| Absolute-offset scheduling (delta) | ❌ Broken for scroll | Same as C1. |
| Event-to-code mapping (delta) | ⚠️ Deviation | Drag with a position uses hover, `mouse.down`, carry, hover and `mouse.up`, not `dragTo` (W6). |
| Timing environment contract / Human timing mode / Best-effort hover (delta) | ✅ Implemented | |

### Coherence (Design)
| Decision | Followed? | Notes |
|---|---|---|
| 1 Step shape | ✅ Yes | `const inputN = rt.<kind>(…)`, `rt.at(offset, { [isPassive,] input })`, `await inputN.perform()`. |
| 2 Arming | ✅ Yes | Once, right before the first acting event; passive plans never arm. |
| 3 Failure signal | ⚠️ Partly | Pointer, typing and wheel ticks are guarded and the probes abort at once. The wheel lead's session and element lookup (`framesOf`, `dispatchEvent`) are neither guarded nor bounded (C1). Most guards are not pinned by tests (W1). |
| 4–7 Path, inner point, visible area, pointer state | ✅ Yes | |
| 8 Moving or covered targets | ⚠️ Partly | Box, trial and key waits are bounded by `boundedMs`. `PROBE_TIMEOUT_MS` is never used (C1). |
| 9 Hover side effects | ✅ Yes | The straight last stretch starts inside the box (`entryPoint`). |
| 10–11 Wheel point and run | ✅ Yes | Clear points are computed on both axes (recorded deviation). |
| 12–14 Typing rhythm, fill sequence, click-in rule | ✅ Yes | |
| 15 Recorded windows | ⚠️ Partly | Typing, approach and wheel end at the offset and the carry is bounded by `nextOffsetMs`. The wheel lead's element wait can push the marker past the offset (C1). |
| 16 Seeding | ✅ Yes | Confirmed against the pre-change prelude. |
| 17 Layout and lint limits by convention | ⚠️ Partly | `max-params` is exceeded in 11 prelude functions, typing `lead` has complexity 11 and `armWheelProbe` has 69 lines (W7). |
| Extra modules | ✅ Recorded | `input-budget-prelude.ts`, `step-kinds.ts` and `composeInput` are recorded in apply-progress. |

### Regressions and the merge
- **e2e round trip**:
  - The user now types with `pressSequentially`.
  - `settledStates` keeps only whole-name states and still compares them exactly, duplicates included.
  - Mutant R1 (a redundant closing fill) is killed by this test, so the filter does not hide a real regression.
  - Key-by-key typing on the replay side is not asserted there; `I-WT` covers it.
- **Managed-profile legacy test**:
  - Still meaningful: status succeeded, the last report is the whole name, the script is regenerated with `patchright`, and `recording.json` is byte-identical.
  - It no longer detects a duplicated whole-name state (R1 survives it).
- **Drift test at 1800 / 2900 ms**:
  - Sound: the offsets count from `rt.start()`, and the `goto` used to consume the first offset under load.
  - It leaves room for natural motion, so compression is not exercised (M10a survives it).
  - The probe with 500 ms and 40 ms gaps stayed within +14 ms.
- **Merged replay-run-log fixes**:
  - The failure-line cap (R3a, R3b) and the pending document check (R3c) are pinned by tests.
  - `script-prelude-failure`, `block-detection`, `replay-failure-frame` and `timeline-replay-screens` pass on the merged tree.
  - README and SECURITY merged without conflict.

### Security
- **No new domain is enabled.** The only new protocol call is `Page.getLayoutMetrics`. `I-PTR` records the methods sent on every session the runtime opens, and mutant S1 (`Runtime.enable`) is killed. The P1 pins show neither `Page.getLayoutMetrics` nor a trial click delivers `Runtime` or `Console` events, with a positive control.
- **No page-world evaluation.** A static check of the new preludes finds no `evaluate`, `addInitScript`, `exposeFunction`, `exposeBinding` or `console` call. Wheel reads run through `Runtime.callFunctionOn` in the existing isolated world. The e2e shadow scroll replay, now driven by the wheel, shows no spy call and no new global.
- **Typed values are not printed.** No marker, `run.json` or error text in the new code carries a value. One gap: the typing error path is not pinned by a test (S3c).
- **No new runtime dependency.** `dependencies` is still `patchright 1.63.0`. `package.json` and `pnpm-lock.yaml` are unchanged since 4f03cde.

### AGENTS.md compliance
- **Lint limits:** `pnpm lint:strict` is clean, but it does not see prelude JavaScript held in strings. Linting the extracted preludes with the same limits finds 19 errors:
  - 7 are the factory-closure pattern (`createX` over 40 lines), which `createScrolling` (107 lines) already had at 4f03cde.
  - The rest are new: `max-params` over 3 in 11 functions, complexity 11 in typing `lead`, and `armWheelProbe` at 69 lines (W7).
- **Hexagonal layout:** depcruise is clean, and all new code is in `src/script-generation/domain/`.
- **Assertions:** no tautological assertions. Type-only and empty-collection assertions all have value assertions or non-empty companions.
- **Commits:** all 18 commits in 4f03cde..1dd312a are Conventional Commits with no AI attribution and no `Co-Authored-By`.
- **README and SECURITY:** both match the code. Wording notes are in S3 and S4.

### TDD Compliance
| Check | Result | Details |
|-------|--------|---------|
| TDD Evidence reported | ✅ | The TDD Cycle Evidence table is in apply-progress. |
| All tasks have tests | ✅ | Every code task (1.3–6.5) names test files; docs and reading tasks are N/A. |
| RED confirmed (tests exist) | ✅ | All 23 listed test files exist. The 6.1–6.4 integration tests were written after the unit-tested code and passed on their first run, as apply-progress says; unit RED preceded the production code. |
| GREEN confirmed (tests pass) | ✅ | All pass in `pnpm quality` and `pnpm test:coverage`. |
| Triangulation adequate | ⚠️ | Broad for geometry, rhythm, wheel plans and streams. Thin for failure racing (no typing failure test; 8 guard mutants survive). |
| Safety Net for modified files | ✅ | Modified files report safety-net counts; new files are marked new. |

**TDD Compliance**: 5/6 checks passed

### Test Layer Distribution (files created or modified by the change)
| Layer | Tests | Files | Tools |
|-------|-------|-------|-------|
| Unit | 392 | 17 | vitest (`new Function` prelude loaders, `runNodeModule` fakes) |
| Integration | 38 | 4 | vitest + headless Patchright Chromium |
| E2E | 5 | 2 | vitest + headless Patchright, the composed app |
| **Total** | **435** | **23** | |

### Changed File Coverage
| File | Line % | Branch % | Uncovered Lines | Rating |
|------|--------|----------|-----------------|--------|
| `src/script-generation/domain/input-context.ts` | 100 | 95 | L33 (defensive `fill.kind` guard) | ✅ Excellent |
| `src/script-generation/domain/render-step.ts` | 96.15 | 100 | L38 (URL parse fallback, pre-existing) | ✅ Excellent |
| `render-input.ts`, `generate-script.ts`, `step-kinds.ts`, `script-prelude.ts` | 100 | 100 | — | ✅ Excellent |
| `*-prelude.ts` (11 new or changed) | 100 | 100 | — | ➖ Not meaningful: each module exports a string, so V8 cannot measure the JavaScript inside. Runtime behavior is covered by the loaders and the integration tests. |
| `src/tui/render/failure-lines.ts` (merged) | 100 | 83.33 | L22 branch | ✅ Excellent |

**Average changed-file coverage (measurable TS modules)**: about 99% lines.

### Assertion Quality
| File | Line | Assertion | Issue | Severity |
|------|------|-----------|-------|----------|
| `tests/integration/script-generation/human-input-pointer.test.ts` | 71 | `expect(bendOf(...)).toBeGreaterThan(MIN_CURVE_PX)` with `MIN_CURVE_PX = 1` | Passes with a straight path (M01); the click's own move at the padding-box offset and integer rounding reach 1 px | WARNING |
| `tests/integration/script-generation/human-input-wheel-typing.test.ts` | 124 | `expect(output).not.toContain('p@ss')` | Substring check misses a value printed one key per line (S3b); the unit test with exact stdout catches it | SUGGESTION |

**Assertion quality**: 0 CRITICAL, 1 WARNING

### Quality Metrics
**Linter**: ✅ No errors (`lint:strict`). The JavaScript held in preludes is not linted (W7).
**Type Checker**: ✅ No errors (node, in-page, tests).

### Issues Found

**CRITICAL**

- **C1. The wheel lead can delay a scroll step past its recorded offset.**
  - **Cause:** in recorded mode, `rt.at` runs the wheel lead before the step marker. The lead calls `scrolling.withSession` (`framesOf`, `elementHandle`) and `scrolling.probeElement` (`dispatchEvent`) with `elementTimeoutMs` (10 s). Neither call is bounded by the lead deadline nor raced against the failure signal. `PROBE_TIMEOUT_MS` (design decision 8) is defined and never used.
  - **Reproduction:** a scroll target attached about 0.8 s after its offset printed `::step` +824 / +826 / +826 ms late. The pre-change plain `scrollTo` printed it at +2 to +3 ms, and a click plan on a late target at +2 ms. A failure raised during that wait aborted the step only 1108 ms later.
  - **Breaks:**
    - human-input-simulation "Recorded-mode budget": the script MUST NOT delay any step past its recorded offset because of simulation, and the ±100 ms tolerance MUST hold.
    - script-generation "Absolute-offset scheduling": human-input simulation MUST NOT delay any step past its offset.
    - The replay-run-log rule that a replay stops at once: during that window the stop waits for the lookup or for the browser to close.
  - **Coverage:** no test covers a late scroll target.
  - **Fix direction:** bound the wheel lead's frame and element lookups by `boundedMs(PROBE_TIMEOUT_MS, deadline, now)` and guard them, or skip the probe when the window is below the wheel floor. Start with a RED test.

**WARNING**

- **W1. Failure racing is mostly unpinned.** 8 of 10 guard mutants survive (M12a–f, M12h, M12j). `typing-prelude.test.ts` has no failure test. The runtime probes show the current code aborts at once during typing in both modes, so the behavior is right today but no test would catch a regression.
- **W2. Other untested branches:**
  - M10i: the wheel stops when ticks run past the deadline.
  - M10m: `LEAD_END_MARGIN_MS` is not pinned at the `rt.at` level.
  - M08c: an iframe counts as a scroller in the wheel probe.
  - M13e: the plan ordinal is taken at creation rather than first draw. This is near-equivalent in generated scripts.
- **W3. Two integration headline checks are weaker than their names.**
  - The "curve" check passes for a straight path (M01).
  - The 1800 / 2900 ms drift test does not exercise compression (M10a survives it).
  - Unit tests kill both mutants and the probe confirms compressed timing, but committed integration coverage of compression is missing.
- **W4. Three scenarios are PARTIAL.**
  - Covered target keeps strict failure: no committed test; the probe confirmed it.
  - No overshoot into outer scroller: the end-of-scroller case is untested; the probe confirmed it.
  - Password privacy: no failing-replay evidence check with a typed secret, and the typing error path is unpinned (S3c).
- **W5. Recorded-mode attribution.** The click-in, typing, wheel and approach run before `rt.mark(N)`, so a failure raised during them names the previous step. The probe printed `::error -` while step 0 was typing. The spec says "error attribution MUST stay as before". The design chose typing before the marker (decisions 2 and 15) but does not discuss attribution of asynchronous failures. Either record this or attribute lead-time failures to step N.
- **W6. Drag does not use `dragTo` when the approach gives a position.** It uses `source.hover({ position })`, `mouse.down`, the carry, `target.hover` and `mouse.up` in `finally`, and falls back to `dragTo` otherwise. Both specs still say "the same Patchright call as before" / "drag to `dragTo`". The decision is in apply-progress, but the specs were not reconciled.
- **W7. The prelude lint-limit convention is not met** (design decision 17 and the task rule). `max-params` is exceeded in pointer-path (`controlPoint`, `routeOf`, `overshootEnd`, `naturalDuration`, the `reach` arrow), wheel (`call` arrow, `sendTicks`, `wheelOn`, `inSession`, `lead`) and input (`carryDrag`). Typing `lead` has complexity 11 and `armWheelProbe` has 69 lines. Nothing in the gate enforces this.

**SUGGESTION**

- **S1.** Under real latency, compressed recorded typing gave way to the closing fill after 10 of 61 keys (value exact, marker on time). The fixture reports every key event with a synchronous request, so this is a worst case, but `KEY_OVERHEAD_MS = 8` underestimates the per-key cost on pages with input listeners.
- **S2.** Stale bookkeeping:
  - Engram `sdd/human-input-simulation/spec` (#1781) still says 9 requirements and "last step natural".
  - The apply-progress P5 note says the `pressSequentially` change is "still to do" (it is done).
  - The design's Open Questions are unchecked although the P1 pins answered them.
  - The TDD row for 3.1 says 14 tests (there are 13).
  - The orchestrator count of 31 tasks differs from the 32 in `tasks.md`.
- **S3.** README wording:
  - It says all motion happens before the step in recorded mode, but the drag carry runs after the marker, bounded by the next step.
  - It calls `KEY_MIN_MS` the fastest key gap, but `BURST_SPEEDUP` makes the real floor 30 ms.
- **S4.** SECURITY says "typed values are never printed, put in an error or logged". Scope that to the input runtime: the merged run-log paragraph says engine errors may quote short values.
- **S5.** Assert the eased speed profile on sampled moves directly; M02b dies only through the "first move within 5 px" checks.
- **S6.** The managed-profile legacy test could assert the whole-name state appears exactly once.

### Verdict
FAIL

All gates pass (quality, coverage and build all exit 0) and 59 of 72 mutants are killed. One spec MUST is broken: a scroll step whose target appears late is delayed past its recorded offset by the wheel lead (C1). Route to sdd-apply with a RED test for the late scroll target.
