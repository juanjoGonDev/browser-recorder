```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:2691e3b7e6913f2db0d2c5950c0c2a34f2021276db876873f9605cd551b6e7c1
verdict: pass
blockers: 0
critical_findings: 0
requirements: 16/16
scenarios: 77/77
test_command: pnpm vitest run <29 changed test files> tests/unit/composition/recording-launch-server-trust.test.ts tests/unit/recording-capture/stamp-offset.test.ts tests/unit/recording-capture/session-timeline.test.ts
test_exit_code: 0
test_output_hash: sha256:ba2c4df05b5df1867d77e19abc60ddf063e25339438081aa030bd720583ce5a7
build_command: pnpm typecheck
build_exit_code: 0
build_output_hash: sha256:9b2eb854867a5f725f22cc70dc2a5ae7672f1ae3d196b782952239166bb857b9
```

## Verification Report

**Change**: recording-restart-pause
**Version**: N/A (delta specs for `recording-capture` and `tui`)
**Mode**: Strict TDD
**Run**: re-verify after remediation (the first verification, FAIL, is kept under History below)
**Candidate**: branch `feat/recording-restart-pause` at `308122255d68c4c9f4302832f10a67ede2cbb9a4` (tree `a4901c31a07c96baa3fd9005ff6b0eec6a33fc5f`), compared against `origin/feat/certificate-vault` (`1a0b6c3`)
**Evidence revision**: sha256 over the candidate commit, its tree, the test output hash and the typecheck output hash (one `key=value` line each)
**Validator**: `gentle-ai sdd-verify-validate` does not exist in gentle-ai 3.7.0; the orchestrator accepted writing this report without it

The first verification's CRITICAL (no TDD Cycle Evidence table) and its four warnings are resolved on the current code. The merge of `origin/feat/certificate-vault` (3081222, typing prelude fix) touches no file of this change. No new CRITICAL or WARNING was found.

### Re-check of the first verification's findings

| Finding | Status | Evidence |
|---------|--------|----------|
| C1 (CRITICAL) no TDD Cycle Evidence table | ✅ Resolved | `apply-progress.md:43-72` has the table for all 29 tasks. Every listed test file exists and passes. RED is honestly marked "Not observed" (T1, A1, A2, E2: contract, refactors, characterization) or "Not recorded" (B1, B2, C1-C3, C5, D1). For the seven "Not recorded" behavior tasks a mutation probe was run (see TDD Compliance): each mutant was killed by the task's test file, so those tests fail for the right reason. |
| W1 `watchCrash` wiring untested | ✅ Resolved | `tests/unit/recording-capture/patchright-browser-session.test.ts` drives `startPatchrightSession` with a fake context. Mutation check: disabling `patchright-browser-session.ts:52` fails "reports a crash of a page opened later"; disabling `:132` fails "reports a crash of the first page". |
| W2 E2 incomplete | ✅ Resolved | `recording-controls-flow.test.ts:66` (restart fails through `failNextLaunch`, retry succeeds, setup kept, 3 plans requested and released) and `:81` (`page-crashed` reaches `RecordingUpdateView.hasCrashedPage` with the events kept). The confirm-free `r` retry itself is TUI behavior, covered by `recording-flow-restart.test.ts > retries with r after a failure without asking, then recovers`. |
| W3 restart confirm spec vs behavior | ✅ Resolved | `specs/tui/spec.md:65` now says `n`, Return or Escape cancel and other keys are ignored; new scenario "Confirm ignores other keys" (`:82`). `keymap-recording-pause.test.ts > answers y, n, Return and Escape and ignores other keys while confirming a restart` asserts all four answers and `s`/`r` returning `null`. Behavior (`keymap.ts:97-100`, `CONFIRM_KEYS`) matches. |
| W4 40x10 THEN clauses not asserted | ✅ Resolved | `recording-screen-pause.test.ts:166-197`: `PAUSED`, `p pause` with `s`/`x` and no `r`, the failure start with `r try again` and `x discard`, the crash message with `p pause` and `s stop and save`, all in the rendered 40x10 frame. |

### Completeness

| Metric | Value |
|--------|-------|
| Tasks total | 29 (T0.1, T1.1-T1.5, A1-A8, B1-B3, C1-C6, D1, E1-E5) |
| Tasks complete | 29 |
| Tasks incomplete | 0 (E2 now matches its task text) |

### Build & Tests Execution

**Build / type-check**: ✅ Passed (`pnpm typecheck`: node, in-page and tests projects, exit 0). `pnpm build` is deferred to CI on PR #24.

**Tests**: ✅ 488 passed / 0 failed / 0 skipped (32 files)
```text
pnpm vitest run <29 changed test files> tests/unit/composition/recording-launch-server-trust.test.ts tests/unit/recording-capture/stamp-offset.test.ts tests/unit/recording-capture/session-timeline.test.ts
Test Files  32 passed (32)
     Tests  488 passed (488)
```
The 29 changed test files are every test file added or modified against `origin/feat/certificate-vault`; `recording-launch-server-trust.test.ts`, `stamp-offset.test.ts` and `session-timeline.test.ts` are unchanged files that the compliance matrix cites. Every test title cited in the History matrix (84 titles) and in the rows below appears as passed in this run. Full suites are deferred to CI.

**Static gates** (all exit 0):

| Command | Result | Output sha256 |
|---|---|---|
| `pnpm typecheck` | ✅ no errors | 9b2eb854867a5f725f22cc70dc2a5ae7672f1ae3d196b782952239166bb857b9 |
| `pnpm lint:strict` | ✅ 0 errors, 0 warnings | b5e8d8e6b04e62c22899478eef300fbe04cd84878c1ff30421cda5d2216fd54e |
| `pnpm deps:check` | ✅ no violations (923 modules) | 4935b4b835b86c398664ba9bb12f168ba0785e66198f12c8945d90ba9acca338 |
| `pnpm deadcode` (knip) | ✅ clean | ba2f4122a272fa27d10b73073707d26ece94a97bc82db9b4b2439d7e0daa4b0f |
| `pnpm format:check` | ✅ clean | 3b80a16956df8a97d1d67e0a82238b19c0b415396e765be74f01e19e5ecddec7 |

**Coverage**: `pnpm test:coverage` is deferred to CI. Subset figures are under Changed File Coverage.

### Spec Compliance Matrix

The spec now has 16 requirements and 77 scenarios (recording-capture 10/48, tui 6/29; the W3 fix added "Confirm ignores other keys"). The 71 scenarios that were already COMPLIANT keep the tests listed in the History matrix; all of those tests passed again in this run. The rows that changed:

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Recording keys and hints | Hints while recording | `recording-screen-pause.test.ts > labels the hints for each state` (80x24) and `> lists the recording hints in the 40x10 frame` | ✅ COMPLIANT |
| Pause banner and frozen clock | Banner at the minimum size | `recording-screen-pause.test.ts > shows PAUSED in the 40x10 frame` | ✅ COMPLIANT |
| Restart confirm | Confirm cancel | `keymap-recording-pause.test.ts > answers y, n, Return and Escape and ignores other keys while confirming a restart`; `reduce-recording-pause.test.ts > opens and cancels the restart confirm without touching events, clock or pause`; `recording-flow-restart.test.ts > asks before restarting while paused and keeps the run on n` | ✅ COMPLIANT |
| Restart confirm | Confirm ignores other keys (new) | `keymap-recording-pause.test.ts > answers y, n, Return and Escape and ignores other keys while confirming a restart` (`s` and `r` map to nothing, so no action is dispatched and the confirm stays open) | ✅ COMPLIANT |
| Restart progress and failure on screen | Failure at the minimum size | `recording-screen-pause.test.ts > shows the start of the failure and the r and x hints in the 40x10 frame`; `> cuts a long failure with an ellipsis and never grows the frame at 40x10` | ✅ COMPLIANT |
| Page crash message | Crash message at the minimum size | `recording-screen-pause.test.ts > shows the crash message and the key hints in the 40x10 frame`; `> keeps the crash notice inside the small frame without losing the keys` | ✅ COMPLIANT |
| Page crash signal | Crash raises the notice (strengthened) | adds `patchright-browser-session.test.ts > reports a crash of the first page` and `> reports a crash of a page opened later`; `recording-controls-flow.test.ts > reports a crashed page on the update view and keeps the events` | ✅ COMPLIANT |

**Compliance summary**: 77/77 scenarios compliant, 0 partial, 0 untested, 0 failing. 16/16 requirements fully compliant.

### Correctness (Static Evidence)

| Area | Status | Notes |
|---|---|---|
| R9 key map (owner) | ✅ Implemented | `keymap.ts`: recording `p s x` (no `r`); paused `p r s x`; both confirms take `y`/`n`/Return/Escape and ignore other keys; failed restart `r x` only; nothing while `isStopping` or `isRestarting`. Hint labels in `recording-banners.ts`: `pause`, `stop and save`, `discard`; paused `continue`, `start over`, `save`, `drop`; failed `try again`, `discard`; confirm `y start over`, `n keep going`. README row (`README.md:111`) matches. `recording-flow.ts:169-177` retries without a confirm after a failure and asks only while paused. |
| Restart, pause, plan release, crash chain | ✅ Implemented | Source unchanged since the first verification (only tests and docs changed); its correctness and race analysis still holds. The crash chain is now tested end to end: adapter wiring, run notice, composition view. |
| Stubs | ✅ Removed | No `not implemented`, `notYetRenewable`, TODO or FIXME in `src` or `tests`. |
| Lint caps, naming, console, headed browsers | ✅ | `lint:strict` clean. The new adapter test uses fake pages and a fake context (no browser). |
| Merge from `origin/feat/certificate-vault` | ✅ Unrelated | 3081222 brings `src/script-generation/domain/typing-prelude.ts`, its goldens and a new test; no file of this change is touched. |
| Versioning | ✅ | `package.json` 0.3.0 is unreleased (latest tag `v0.2.0`); no bump needed. |

### Coherence (Design)

Unchanged from the first verification: D1-D17 followed, with the recorded D14 deviation (`watchCrash` in `page-crash-watch.ts`), now covered by the wiring test.

### TDD Compliance

| Check | Result | Details |
|-------|--------|---------|
| TDD Evidence reported | ✅ | "TDD Cycle Evidence" table in `apply-progress.md:43-72` |
| All tasks have tests | ✅ | Every behavior task names an existing test file; docs, merge and check tasks are `n/a` |
| RED confirmed (tests exist) | ✅ | Every test file named in the table exists. RED was observed for A3-A7 and B3; not recorded for B1, B2, C1-C3, C5, D1 (mutation probes below); not applicable to T1, A1, A2, C4, E2 (contract, refactors, characterization) |
| GREEN confirmed (tests pass) | ✅ | 32/32 files, 488/488 tests |
| Triangulation adequate | ✅ | Multiple distinct cases per behavior; E2 now has three end-to-end cases |
| Safety Net for modified files | ✅ | The table states it in prose. Independently checked: 0 `it` and 0 `expect` removed from the 13 modified test files |

**TDD Compliance**: 6/6 checks passed

Mutation probes for the tasks without a recorded RED (each applied to the source, the task's test file run, then reverted with `git checkout`):

| Task | Mutation | Test file | Result |
|------|----------|-----------|--------|
| B1 | `release()` no longer marks the plan released | `renewable-plan.test.ts` | killed (1 failed) |
| B2 | `hasCrashedPage` mapped to `false` | `recording-views.test.ts` | killed (1 failed) |
| C1 | recording state uses the paused key table | `keymap-recording-pause.test.ts` | killed (1 failed) |
| C2 | resume no longer moves `startedAtMs` forward | `reduce-recording-pause.test.ts` | killed (1 failed) |
| C3 | paused header shows `REC` | `recording-screen-pause.test.ts` | killed (2 failed) |
| C5 | `r` after a failure no longer restarts directly | `recording-flow-restart.test.ts` | killed (1 failed) |
| D1 | crash emits `page-closed` | `page-crash-watch.test.ts` | killed (2 failed) |
| W1 | each `watchCrash` call disabled in turn | `patchright-browser-session.test.ts` | killed (1 failed each) |

### Test Layer Distribution

| Layer | Tests | Files | Tools |
|-------|-------|-------|-------|
| Unit | 440 | 29 | Vitest (fakes; `recording-controls-flow` runs through `app-services-rig`; the adapter test uses a fake context) |
| Integration | 48 | 3 | Vitest + headless Patchright (`page-initiated-navigation`), `tui-session`, `create-app-services` |
| E2E | 0 | 0 | not part of this change |
| **Total** | **488** | **32** | |

### Changed File Coverage

Subset run (the change's tests only, reports written outside the repo). These are lower bounds; the full run is in CI. The subset run exits 1 only because the repo's per-file thresholds apply to files this change does not touch.

| File | Line % | Branch % | Rating |
|------|--------|----------|--------|
| `src/composition/recording-launch.ts` | 100 | 87.5 | ✅ |
| `src/composition/recording-views.ts` | 100 | 87.5 | ✅ |
| `src/composition/renewable-plan.ts` | 100 | 100 | ✅ |
| `src/recording-capture/adapters/page-crash-watch.ts` | 100 | 100 | ✅ |
| `src/recording-capture/adapters/patchright-browser-session.ts` | 94.33 | 88.88 | ✅ (with its headless integration tests; 77.35 / 44.44 from the subset alone) |
| `src/recording-capture/application/recording-contracts.ts` | 100 | 100 | ✅ |
| `src/recording-capture/application/recording-session.ts` | 100 | 97.5 | ✅ |
| `src/recording-capture/application/save-queue.ts` | 100 | 100 | ✅ |
| `src/recording-capture/application/session-capture.ts` | 100 | 96 | ✅ |
| `src/recording-capture/application/session-timeline.ts` | 97.82 | 80 | ✅ |
| `src/recording-capture/application/timeline-pause.ts` | 100 | 100 | ✅ |
| `src/recording-capture/domain/reconcile-pages.ts` | 100 | 100 | ✅ |
| `src/tui/application/recording-flow.ts` | 95.28 | 85.48 | ✅ |
| `src/tui/application/recording-intents.ts` | 100 | 100 | ✅ |
| `src/tui/application/screen-router.ts` | 100 | 100 | ✅ |
| `src/tui/application/tui-controller.ts` | 94.68 | 86.48 | ⚠️ Acceptable |
| `src/tui/domain/app-reducer.ts` | 87.93 | 62.5 | ⚠️ Acceptable (uncovered lines are unrelated handlers) |
| `src/tui/domain/keymap.ts` | 100 | 98.27 | ✅ |
| `src/tui/domain/reduce-recording.ts` | 100 | 100 | ✅ |
| `src/tui/render/screens/recording-banners.ts` | 100 | 90 | ✅ |
| `src/tui/render/screens/recording-screen.ts` | 100 | 98.11 | ✅ |

### Assertion Quality

| File | Line | Assertion | Issue | Severity |
|------|------|-----------|-------|----------|
| `tests/unit/recording-capture/recording-restart.test.ts` | 124-137 | `offsetMs: 2000`, `durationMs: 2000` | Carried over (S2): the fake clock never advances inside renew/launch | SUGGESTION |
| `tests/unit/composition/recording-launch-restart.test.ts` | 59-70 | `live.stop()` before the release counts | Carried over (S3): masks the `isClosed` subscriber path | SUGGESTION |

**Assertion quality**: 0 CRITICAL, 0 WARNING. The two first-run warnings (misleading keymap title, unasserted 40x10 frames) are fixed. The new tests assert rendered text, emitted signals and saved recordings; no tautologies, no ghost loops, no type-only assertions (the contract test uses `expectTypeOf`, checked by `typecheck`).

### Quality Metrics

**Linter**: ✅ No errors, no warnings (`pnpm lint:strict`)
**Type Checker**: ✅ No errors (`pnpm typecheck`)

### Issues Found

**CRITICAL**: None.

**WARNING**: None.

**SUGGESTION** (none blocks archive):
- S1 (carried over). `src/recording-capture/application/recording-session.ts:129-131`: a stop, discard or Ctrl+C during a restart still renews (copies a real profile again) and launches a browser only to close it. Check `this.outcome !== null` before `renew()` and before `launchSession`. Behavior change: needs its own task.
- S2 (carried over). `tests/unit/recording-capture/recording-restart.test.ts:124`: advance the fake clock inside the fake renewer or launcher to pin "the clock restarts at launch".
- S3 (carried over). `tests/unit/composition/recording-launch-restart.test.ts:59`: wait for the release with `vi.waitFor` before `stop()`.
- S4 (carried over). `src/recording-capture/application/timeline-pause.ts:84`: a non-hover signal received during the pause but applied after the resume is recorded (accepted by D12/D13).
- S5 (carried over). `src/tui/render/screens/recording-screen.ts:36-39`: after a failed restart the header still reads `● REC`; while paused the crash notice still says "pause and start over".
- S6 (carried over). `src/composition/renewable-plan.ts:34`: `renew` does not re-check `isReleased` after `forRecording` resolves (unreachable today).
- S7. `openspec/changes/recording-restart-pause/apply-progress.md:47`: the evidence table has no SAFETY NET or REFACTOR column and gives triangulation in words. The mutation probes above stand in for the unrecorded RED runs; future changes should record RED when it happens.
- S8. `src/tui/domain/key-tables.ts:43`: the pre-existing comment "Anything but an explicit `y` means no." contradicts `lookup`, which ignores unmapped keys (now the documented behavior). Outside this change's files.
- S9. `tests/unit/recording-capture/patchright-browser-session.test.ts:42`: `mkdtempSync` creates a temp folder per test that is never removed.
- S10. `tests/unit/composition/recording-controls-flow.test.ts:30-36`: the first test repeats the body of `begin()`; there is also no blank line before the test at line 66.

### Verdict

**PASS**. The CRITICAL and the four warnings of the first verification are resolved, all 77 scenarios have passing covering tests, every static gate is green, and only suggestions remain.

## History

The first verification follows unchanged, except that its headings are one level deeper and its envelope is summarized here so this file has a single envelope. Superseded envelope: verdict `fail`, blockers 1, critical findings 1, requirements 11/16, scenarios 71/76, test exit 0 (`sha256:600aa6604fe6a0ffbc9d5dd5815a511614e8ad720974f7b8739d9d9ee4c83dbf`), build exit 0 (`sha256:9e40dc5c016ecd32c5dc66031bfecaec277b7e0044b80e22d5a7bb09f7abdb00`), evidence `sha256:607ec948df41f55b94d53a4019eb3a5058887b537bab18b5003a3ba2aba0d1e7`.

### First verification (FAIL, candidate 12f741d)

**Change**: recording-restart-pause
**Version**: N/A (delta specs for `recording-capture` and `tui`)
**Mode**: Strict TDD
**Candidate**: branch `feat/recording-restart-pause` at `12f741dcd722ee7752a967cb3fa7e98bb490313f`, compared against `origin/feat/certificate-vault` (`4ec8077`)

The only CRITICAL finding is a missing Strict TDD evidence table in apply-progress, which is a process artifact. No behavioral CRITICAL was found: the owner's key map, restart reuse and pause semantics match the specs and design, and every change test passes.

#### Completeness

| Metric | Value |
|--------|-------|
| Tasks total | 29 (T0.1, T1.1-T1.5, A1-A8, B1-B3, C1-C6, D1, E1-E5) |
| Tasks complete | 29 |
| Tasks incomplete | 0 (but E2 is only partly implemented, see W2) |

#### Build & Tests Execution

**Build / type-check**: ✅ Passed (`pnpm typecheck`: node, in-page and tests projects, exit 0). `pnpm build` is deferred to CI on PR #24.

**Tests**: ✅ 450 passed / 0 failed / 0 skipped (29 files: the 28 test files this change touches plus `recording-launch-server-trust.test.ts` as a safety net)
```text
pnpm vitest run <28 changed test files> tests/unit/composition/recording-launch-server-trust.test.ts
Test Files  29 passed (29)
     Tests  450 passed (450)
```
Broader regression run: `pnpm vitest run tests/unit tests/integration/tui tests/integration/recording-capture` gave 356 files and 4668 passed, with 2 skipped (headed-only tests, skipped by design). Exit 0. `tests/integration/composition/production-services.test.ts` was not run because it fails in this worktree only because of the folder name. The full `pnpm quality` is deferred to CI.

**Static gates** (all exit 0):

| Command | Result | Output sha256 |
|---|---|---|
| `pnpm lint:strict` | ✅ 0 errors, 0 warnings | c05223842d77866382ba3dcf8c3923fb4a969c7350de75811805c41e216cf113 |
| `pnpm deps:check` | ✅ no violations (src 401 modules, tests 921 modules) | 005365f131bae270a3b45ebb5c4be10f82e1762150d9d80a4db7fea6589153e6 |
| `pnpm deadcode` (knip) | ✅ clean | 0e1b9cd58ab8de78441a156320d1ad1c61a9fa9343a41110e4379d69e1a8345a |
| `pnpm format:check` | ✅ clean | 4c7e8f261e4e62f7ed9b002a7cfbfd72fc9a421a2fcfb1e24f6b76397c32f0fb |

**Coverage**: `pnpm test:coverage` is deferred to CI. A subset run (the change's tests only, reports written outside the repo) is listed under Changed File Coverage below.

#### Spec Compliance Matrix

##### recording-capture

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Monotonic offsets | Clock jump | `stamp-offset.test.ts > never moves backward when the clock jumps back`; `session-timeline.test.ts > keeps offsets non-decreasing across a backward clock jump` | ✅ COMPLIANT |
| Monotonic offsets | Pause leaves no gap | `timeline-pause.test.ts > leaves no gap after a 30 s pause`; `recording-pause.test.ts > records again after the resume` | ✅ COMPLIANT |
| Monotonic offsets | Several pauses add up | `timeline-pause.test.ts > adds up several pauses` (9000 ms; `durationMs = max(lastOffsetMs, elapsedMs)`) | ✅ COMPLIANT |
| Monotonic offsets | Stop while paused | `recording-pause.test.ts > freezes durationMs at the pause start when stopping` | ✅ COMPLIANT |
| Monotonic offsets | Browser closed while paused | `recording-pause.test.ts > saves a complete recording with the frozen duration when the browser closes` | ✅ COMPLIANT |
| Pause and resume | No events while paused | `recording-pause.test.ts > stores no event and writes no draft while paused`; `timeline-pause.test.ts > drops DOM signals and leaves the action clock untouched` | ✅ COMPLIANT |
| Pause and resume | Toggle is idempotent | `recording-pause.test.ts > does nothing when pausing twice or resuming without a pause`; `timeline-pause.test.ts > does nothing when it is already paused` | ✅ COMPLIANT |
| Pause and resume | Resume without pause | same, plus `timeline-pause.test.ts > does not move the clock when resuming a run that is not paused` | ✅ COMPLIANT |
| Pause and resume | Schema unchanged | `recording-pause.test.ts > keeps the schema and the event fields unchanged` | ✅ COMPLIANT |
| Resume reconciles the pages | Navigation while paused | `timeline-pause.test.ts > appends one goto to the last URL at the resume offset`; `reconcile-pages.test.ts > adds one goto to the last URL of a page whose URL changed` | ✅ COMPLIANT |
| Resume reconciles the pages | Tab opened while paused | `recording-pause.test.ts > appends the reconciliation events and saves them`; `reconcile-pages.test.ts > adds page-opened by the user and a goto for a page with a URL` | ✅ COMPLIANT |
| Resume reconciles the pages | Tab closed while paused | `timeline-pause.test.ts > appends page-opened and page-closed for tabs changed while paused`; `reconcile-pages.test.ts > adds page-closed for a recorded page that closed` | ✅ COMPLIANT |
| Resume reconciles the pages | Opened and closed while paused | `reconcile-pages.test.ts > adds nothing for a page that opened and closed while paused` | ✅ COMPLIANT |
| Resume reconciles the pages | Nothing changed | `recording-pause.test.ts > appends nothing when the pages did not change`; `timeline-pause.test.ts > appends nothing when no page changed` | ✅ COMPLIANT |
| Stale hovers are dropped after a resume | Hover traced before the pause | `timeline-pause.test.ts > drops a hover traced before the resume` | ✅ COMPLIANT |
| Stale hovers are dropped after a resume | Hover after the resume | `timeline-pause.test.ts > keeps a hover traced after the resume` (+ `never drops a click by age`) | ✅ COMPLIANT |
| Dialogs while paused | Answer while paused | `recording-pause.test.ts > answers in the browser, clears the prompt and records nothing while paused` | ✅ COMPLIANT |
| Dialogs while paused | No deferred dialog event | same test (resumes, then asserts no event) | ✅ COMPLIANT |
| Dialogs while paused | Opened while paused by a recorded pre-pause action, answered after the resume | `recording-pause.test.ts > records a dialog opened while paused and answered after the resume` | ✅ COMPLIANT |
| Certificate requests while paused | Request while paused | `recording-pause.test.ts > are still collected and saved while paused` | ✅ COMPLIANT |
| Restart the recording | Restart keeps the identity | `recording-restart.test.ts > keeps the identity and hands the new target to the same launch` | ✅ COMPLIANT |
| Restart the recording | Empty draft at once | `recording-restart.test.ts > writes an empty draft before any new event`; `> runs the effects in order: close, empty draft, renew, launch` | ✅ COMPLIANT |
| Restart the recording | Timeline and pending dialog reset | `recording-restart.test.ts > resets the events, the pending dialog and the certificate requests`; `recording-controls-flow.test.ts` | ✅ COMPLIANT |
| Restart the recording | Certificate request tracker reset | `recording-restart.test.ts > collects and saves the same certificate origin again` | ✅ COMPLIANT |
| Restart the recording | Clock restarts | `recording-restart.test.ts > restarts the clock when the new browser is launched` (see S2) | ✅ COMPLIANT |
| Restart the recording | Restart while paused | `recording-restart.test.ts > ends unpaused when restarted while paused` | ✅ COMPLIANT |
| Restart the recording | Empty start URL | `recording-restart.test.ts > opens a blank page again when there is no start URL` | ✅ COMPLIANT |
| Restart the recording | Certificate is not unlocked again | `recording-restart.test.ts > hands the same certificate to the new browser` (same in-memory handoff, renewer only); `recording-flow-restart.test.ts > never opens the form or a password prompt on a restart` | ✅ COMPLIANT |
| Restart the recording | Fresh profile copy | `renewable-plan.test.ts > releases the current plan and plans again for the same choice`; `recording-launch-restart.test.ts > plans a fresh profile for the restart and releases the first one` | ✅ COMPLIANT |
| Restart the recording | Not available after the end | `recording-restart.test.ts > does nothing after the recording ended` | ✅ COMPLIANT |
| Restart the recording | Restart while stopping | same `outcome !== null` guard (`stop()` sets the outcome synchronously); `keymap-recording-pause.test.ts > maps nothing while restarting or stopping` | ✅ COMPLIANT |
| Restart failure state | Launch fails | `recording-restart.test.ts > rejects, closes the old browser and leaves an empty draft`; `> makes no automatic retry` | ✅ COMPLIANT |
| Restart failure state | Retry succeeds | `recording-restart.test.ts > clears the failure and records again when a retry succeeds`; `recording-flow-restart.test.ts > retries with r after a failure without asking, then recovers` | ✅ COMPLIANT |
| Restart failure state | Retry fails again | `recording-restart.test.ts > makes exactly one attempt per call when a retry fails again` | ✅ COMPLIANT |
| Restart failure state | Many failures | `recording-restart.test.ts > attempts the sixth restart after five failures like the first` | ✅ COMPLIANT |
| Restart failure state | Discard after failure | `recording-restart.test.ts > lets discard end the run without relaunching`; `recording-launch-restart.test.ts > restores once when the run ends from a failed restart` | ✅ COMPLIANT |
| Restart failure state | Failed attempt releases its profile copy | `recording-launch-restart.test.ts > releases the plan of a failed restart by the final release, once`; `> releases the failed plan by the next restart, then each plan once` | ✅ COMPLIANT |
| Certificate trust and plan release per run | Restore once across restarts | `recording-launch-restart.test.ts > trusts once and restores once across two restarts then stop` | ✅ COMPLIANT |
| Certificate trust and plan release per run | Plan released once each | `recording-launch-restart.test.ts > releases every plan exactly once across two restarts and a stop` | ✅ COMPLIANT |
| Certificate trust and plan release per run | Discard after restarts | `recording-launch-restart.test.ts > restores once and releases the last plan once on discard after a restart` | ✅ COMPLIANT |
| Certificate trust and plan release per run | Browser closes after a restart | `recording-launch-restart.test.ts > does the same when the browser closes by itself after a restart` (see S3) | ✅ COMPLIANT |
| Certificate trust and plan release per run | Stop or discard from the failed state | discard: `> restores once when the run ends from a failed restart`; stop: `> releases the plan of a failed restart by the final release, once` (one `release()` = restore + `plans.release()`, both idempotent) | ✅ COMPLIANT |
| Certificate trust and plan release per run | Server trust unchanged | `recording-launch-server-trust.test.ts` (9 tests, unchanged, green) | ✅ COMPLIANT |
| Page crash signal | Crash raises the notice | `recording-crash.test.ts > publishes the notice and keeps the session open`; `page-crash-watch.test.ts > emits page-crashed with the id of the page that crashed` | ✅ COMPLIANT |
| Page crash signal | Other pages keep recording | `session-capture.test.ts > keeps capturing on the other pages` | ✅ COMPLIANT |
| Page crash signal | Notice stays | `recording-crash.test.ts > keeps reporting the notice while events arrive` | ✅ COMPLIANT |
| Page crash signal | Restart clears the notice | `recording-restart.test.ts > clears the crash notice` | ✅ COMPLIANT |
| Page crash signal | Crash while paused | `recording-pause.test.ts > reports the notice and stores nothing` | ✅ COMPLIANT |

##### tui

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Recording keys and hints | Hints while recording | `recording-screen-pause.test.ts > labels the hints for each state` (default size only; `p pause` never asserted at 40x10) | ⚠️ PARTIAL |
| Recording keys and hints | Hints while paused | `recording-screen-pause.test.ts > labels the hints for each state`; `> fits every hint of the paused state in 40 columns` | ✅ COMPLIANT |
| Recording keys and hints | Keys map while recording | `keymap-recording-pause.test.ts > pauses with p while recording and does not map r`; `recording-flow-restart.test.ts > does not offer a restart while recording` | ✅ COMPLIANT |
| Recording keys and hints | Keys map while paused | `keymap-recording-pause.test.ts > continues with p, starts over with r, and still stops or discards while paused` | ✅ COMPLIANT |
| Recording keys and hints | Keys disabled while stopping | `keymap-recording-pause.test.ts > maps nothing while restarting or stopping` | ✅ COMPLIANT |
| Recording keys and hints | Keys disabled while relaunching | same, plus `recording-flow-restart.test.ts > ignores keys while a restart is running` | ✅ COMPLIANT |
| Recording keys and hints | Pure rendering | `recording-screen-pause.test.ts > renders the same frame twice for the same state` | ✅ COMPLIANT |
| Pause banner and frozen clock | Banner and frozen clock | `recording-screen-pause.test.ts > shows PAUSED instead of REC and freezes the elapsed clock` | ✅ COMPLIANT |
| Pause banner and frozen clock | Resume continues the clock | `recording-screen-pause.test.ts > keeps counting while recording and continues after a resume`; `reduce-recording-pause.test.ts > freezes the clock when an update reports a pause and moves it forward on resume`; `recording-flow-restart.test.ts > pauses and resumes the run by the screen state, syncing the clock first` | ✅ COMPLIANT |
| Pause banner and frozen clock | Banner at the minimum size | `> fits every hint of the paused state in 40 columns` renders the 40x10 frame but asserts only the hint row; `PAUSED` is never asserted at 40x10 | ⚠️ PARTIAL |
| Restart confirm | Confirm shown | `recording-flow-restart.test.ts > asks before restarting while paused and keeps the run on n`; `recording-screen-pause.test.ts > asks before starting over with the consequence and a default of no` | ✅ COMPLIANT |
| Restart confirm | Confirm yes | `recording-flow-restart.test.ts > restarts once on y and shows the recording running again` | ✅ COMPLIANT |
| Restart confirm | Confirm cancel | `n`, Escape and Return are covered; "another key" is ignored and the confirm stays open, which contradicts this scenario (W3) | ⚠️ PARTIAL |
| Restart confirm | Confirm at the minimum size | `recording-screen-pause.test.ts > shows the whole restart confirm at the smallest size` | ✅ COMPLIANT |
| Restart confirm | Confirm while paused | `recording-flow-restart.test.ts > asks before restarting while paused and keeps the run on n`; `reduce-recording-pause.test.ts > opens and cancels the restart confirm without touching events, clock or pause` | ✅ COMPLIANT |
| Restart confirm | Restart is not offered while recording | `recording-flow-restart.test.ts > does not offer a restart while recording` | ✅ COMPLIANT |
| Restart progress and failure on screen | Restart in progress | `recording-screen-pause.test.ts > shows a restarting banner, an empty timeline and elapsed zero` | ✅ COMPLIANT |
| Restart progress and failure on screen | Restart succeeded | `reduce-recording-pause.test.ts > clears the failure, the crash notice and the pause when the restart succeeds`; `recording-flow-restart.test.ts > restarts once on y ...` | ✅ COMPLIANT |
| Restart progress and failure on screen | Restart failed | `recording-screen-pause.test.ts > wraps the restart failure and offers only retry and discard`; `recording-flow-restart.test.ts > keeps the screen and reports the failure when the restart rejects` | ✅ COMPLIANT |
| Restart progress and failure on screen | Retry from the failure | `recording-flow-restart.test.ts > retries with r after a failure without asking, then recovers` | ✅ COMPLIANT |
| Restart progress and failure on screen | Discard from the failure | `recording-flow-restart.test.ts > ignores s and p after a failure and discards through the confirm` | ✅ COMPLIANT |
| Restart progress and failure on screen | Failure at the minimum size | `> cuts a long failure with an ellipsis and never grows the frame at 40x10` asserts the frame size and the `…` cut, not the start of the message or the `r`/`x` hints at 40x10 | ⚠️ PARTIAL |
| Page crash message | Crash message | `recording-screen-pause.test.ts > names the crash, suggests pausing to start over or stopping, and keeps the events` | ✅ COMPLIANT |
| Page crash message | Message stays | same test (events listed); `reduce-recording-pause.test.ts > follows the crash flag of the update both ways`; `recording-crash.test.ts > keeps reporting the notice while events arrive` | ✅ COMPLIANT |
| Page crash message | Message cleared by a restart | `reduce-recording-pause.test.ts > clears the failure, the crash notice ...`; `recording-restart.test.ts > clears the crash notice` | ✅ COMPLIANT |
| Page crash message | Crash message at the minimum size | `> keeps the crash notice inside the small frame without losing the keys` asserts the hints but not the crash message | ⚠️ PARTIAL |
| Restart does not leave the recording screen | Stay on the screen | `recording-flow-restart.test.ts > never opens the form or a password prompt on a restart` | ✅ COMPLIANT |
| Restart does not leave the recording screen | Stop after a restart | `recording-flow-restart.test.ts > stops and saves after a restart, back in the library` | ✅ COMPLIANT |

**Compliance summary**: 71/76 scenarios compliant, 5 partial, 0 untested, 0 failing. 11/16 requirements are fully compliant. All 10 recording-capture requirements are complete; 5 of the 6 tui requirements have one partial scenario each.

A scratch render probe (written outside the repo) confirms that at 40x10 the current code shows `PAUSED`, `p pause  s stop and save  x discard`, the failure start plus `r try again  x discard`, and the wrapped crash notice. So the 4 min-size partials are gaps in what the tests assert, not defects in behavior today.

#### Correctness (Static Evidence)

| Area | Status | Notes |
|---|---|---|
| R9 key map (owner) | ✅ Implemented | `keymap.ts`: recording `p s x` (no `r`); paused `p r s x`; restart and discard confirms take `y`/`n`/Return/Escape; failed restart takes `r x` only; nothing while `isStopping` or `isRestarting`. `recording-flow.ts requestRestart` retries without a confirm when `restartError !== null` and asks only while paused. The controller's `isBusy` also drops keys while the awaited restart runs. Hints: `pause` / `continue` / `start over` / `save` / `drop` / `try again`. |
| Restart reuses the setup | ✅ Implemented | `RecordingRun.relaunch` keeps `name`, `slug`, `startUrl`, `browser` and `createdAt`, and the in-memory `clientCertificate` object. Only `target` is replaced, via `renewer.renew()` (`RenewablePlan`: release, then `planner.forRecording(initial.choice)`). No path reaches the vault. |
| Empty draft, resets | ✅ Implemented | D3 order is followed exactly: detach, cancel and await saves, quiet close, fresh capture, awaited `saveNow(empty)`, publish, renew, launch, fresh capture (clock at launch), attach, publish. A fresh `SessionCapture` resets the timeline, dialog, requests and crash flag. The composition tracker resets through the empty save. |
| Plan release and CA restore exactly once | ✅ Implemented | `RenewablePlan.release` and `trustForLaunch` restore are both idempotent. `release` runs on `isClosed` and in the stop/discard `finally`, after `finish()`/`abandon()` have awaited any running restart, so release can never overlap a renew. A failed plan or launch leaves at most one held plan, released by the next renew or the final release. |
| Races | ✅ No spec-breaking race found | `restart()` is a no-op once an outcome exists and reuses a running call. `stop()`/`discard()` await the restart. Stale browser signals are dropped by the `this.browser === session` guard, and the old browser's `browser-closed` after the detach is ignored. A debounced save in flight is awaited and a pending one cancelled before the empty save, and `take()` is lazy, so no old events can reach disk after `saveNow(empty)`. `pause`/`resume` are no-ops without a browser. |
| Pause gate and clock | ✅ Implemented | `applyGatedSignal` drops DOM and dialog signals; navigation, page-opened and page-closed are tracked with `events`/`lastOffsetMs` restored; a closed last page still ends the run. `elapsedMs` freezes at `pausedAtMs`, so `durationMs` is frozen on stop, on browser close and on SIGINT (which uses `stop()`). Resume shifts `t0`. `durationMs` is 0 without a browser. |
| Reconcile | ✅ Implemented | `reconcilePages`: changed URL gives `goto`; new page gives `page-opened` (`about:blank`, cause `user`) plus `goto` when not blank; closed page gives `page-closed` (last); opened then closed gives nothing. All events carry the resume offset. `page1` is pre-registered, so no spurious `page-opened`. |
| Stale hover / paused dialogs | ✅ Implemented | Only `hover` is dropped when `receivedAt - ageMs < resumedAtMs`. A dialog answered while paused is sent to the browser, the prompt clears and nothing is recorded or saved. A dialog opened while paused by a recorded pre-pause action and answered after resume is recorded; a dialog caused by an omitted paused action remains omitted. |
| Crash chain | ✅ Implemented / ⚠️ partially tested | adapter `watchCrash` (queued) is called for the first page and `context.on('page')`, then `page-crashed`, then `SessionCapture` returns `'notice'`, then `RecordingUpdate.hasCrashedPage` (false once closed), then `toRecordingUpdateView`, then the reducer, then the banner notice. The wiring calls themselves are untested (W1). |
| WP1 stubs | ✅ Removed | No `not implemented`, `notYetRenewable`, TODO or FIXME in `src` or `tests`. |
| Lint caps, naming, console, headed browsers | ✅ | `lint:strict` is clean. Largest touched files: `tui-controller.ts` 286 lines, `recording-flow.ts` 264, `recording-session.ts` 250. Booleans use `is`/`has`. No `console` in `src`. The only `isHeadless: false` in a touched test is an expectation over a fake launcher, not a real browser. |
| Versioning | ✅ | `package.json` 0.3.0 is unreleased (latest tag `v0.2.0`), so no bump is needed, as the design says. |

#### Coherence (Design)

| Decision | Followed? | Notes |
|---|---|---|
| D1 renewer port | ✅ Yes | `launch-target-renewer.ts`; `launchSession` is shared with `startRecording` |
| D2 run split | ✅ Yes | `SessionCapture`, `SaveQueue`; contracts split into `recording-contracts.ts` (R10) |
| D3 restart order | ✅ Yes | exact order; asserted by the effects-order test |
| D4 failure state | ✅ Yes | rejects; `browser = null`; empty draft; no backoff |
| D5 concurrency | ✅ Yes | see Races (S1 on the wasted relaunch during stop) |
| D6 plan holder | ✅ Yes | `renewable-plan.ts`; choice taken from the first plan |
| D7 trust and tracker | ✅ Yes | trust once, restore once, single subscription |
| D8-D10 pause gate and clock | ✅ Yes | `timeline-pause.ts` pure functions |
| D11 reconcile | ✅ Yes | in `resumeTimeline` (R11) |
| D12 stale hovers | ✅ Yes | hover only |
| D13 dialogs | ✅ Yes | decided at answer time |
| D14 crash | ✅ Yes, with a deviation | `watchCrash` lives in the new `page-crash-watch.ts` instead of inside `patchright-browser-session.ts` (recorded in apply-progress) |
| D15 confirm flag | ✅ Yes | `isConfirmingRestart`; `screen-router.answerRecording` routes `y` |
| D16 TUI clock | ✅ Yes | `pauseClock` in `reduce-recording.ts`; elapsed is 0 while restarting or failed |
| D17 keys | ✅ Yes | UI gating only; `run.restart()` stays callable in any state |

#### TDD Compliance

| Check | Result | Details |
|-------|--------|---------|
| TDD Evidence reported | ❌ | `apply-progress.md` (and Engram `apply-progress*`) has no "TDD Cycle Evidence" table. RED is narrated for A3-A7 and B3 only. A1/A2 were refactors written together with their tests. C1-C5 and D1 have no RED/GREEN record. E2 was characterization (green on first run, test-only). |
| All tasks have tests | ✅ | Every behavior task has a test file (A1-A7, B1-B3, C1-C5, D1, E2) |
| RED confirmed (tests exist) | ✅ | All 13 new test files exist |
| GREEN confirmed (tests pass) | ✅ | 29/29 files, 450/450 tests |
| Triangulation adequate | ✅ | Multiple distinct cases per behavior. Single-case: E2 (one end-to-end test, by design) |
| Safety Net for modified files | ⚠️ | Not reported. Independently checked: 0 `expect` and 0 `it` removed from the 9 modified test files |

**TDD Compliance**: 4/6 checks passed (1 ❌, 1 ⚠️)

#### Test Layer Distribution

| Layer | Tests | Files | Tools |
|-------|-------|-------|-------|
| Unit | 402 | 26 | Vitest (fakes; includes `recording-controls-flow` through `app-services-rig`) |
| Integration | 48 | 3 | Vitest + headless Patchright (`page-initiated-navigation`); `tui-session`; `create-app-services` (modified only) |
| E2E | 0 | 0 | not part of this change |
| **Total** | **450** | **29** | |

Restart, pause and crash logic is covered at unit and application level over fakes. The headless `chrome://crash` integration was dropped by design (R16).

#### Changed File Coverage

Subset run: the change's tests only, with reports written to the scratchpad. These are lower bounds; the full run is in CI.

| File | Line % | Branch % | Rating |
|------|--------|----------|--------|
| `src/composition/recording-launch.ts` | 100 | 87.5 | ✅ |
| `src/composition/recording-views.ts` | 100 | 87.5 | ✅ |
| `src/composition/renewable-plan.ts` | 100 | 100 | ✅ |
| `src/recording-capture/adapters/page-crash-watch.ts` | 100 | 100 | ✅ |
| `src/recording-capture/adapters/patchright-browser-session.ts` | 64.15 | 33.33 | ⚠️ (subset only; covered by integration/e2e suites in CI) |
| `src/recording-capture/application/recording-contracts.ts` | 100 | 100 | ✅ |
| `src/recording-capture/application/recording-session.ts` | 100 | 97.5 | ✅ |
| `src/recording-capture/application/save-queue.ts` | 100 | 100 | ✅ |
| `src/recording-capture/application/session-capture.ts` | 100 | 96 | ✅ |
| `src/recording-capture/application/session-timeline.ts` | 97.82 | 80 | ✅ |
| `src/recording-capture/application/timeline-pause.ts` | 100 | 100 | ✅ |
| `src/recording-capture/domain/reconcile-pages.ts` | 100 | 100 | ✅ |
| `src/tui/application/recording-flow.ts` | 95.28 | 85.48 | ✅ |
| `src/tui/application/recording-intents.ts` | 100 | 100 | ✅ |
| `src/tui/application/screen-router.ts` | 100 | 100 | ✅ |
| `src/tui/application/tui-controller.ts` | 94.68 | 86.48 | ⚠️ Acceptable |
| `src/tui/domain/app-reducer.ts` | 87.93 | 62.5 | ⚠️ Acceptable (uncovered lines are unrelated handlers) |
| `src/tui/domain/keymap.ts` | 100 | 98.27 | ✅ |
| `src/tui/domain/reduce-recording.ts` | 100 | 100 | ✅ |
| `src/tui/render/screens/recording-banners.ts` | 100 | 90 | ✅ |
| `src/tui/render/screens/recording-screen.ts` | 100 | 98.11 | ✅ |

#### Assertion Quality

| File | Line | Assertion | Issue | Severity |
|------|------|-----------|-------|----------|
| `tests/unit/tui/keymap-recording-pause.test.ts` | 52-62 | title "cancels on anything else" + `expect(press(asking, char('s'))).toBeNull()` | The title says other keys cancel; the assertion proves they are ignored (see W3) | WARNING |
| `tests/unit/tui/recording-screen-pause.test.ts` | 111, 139, 150, 158 | 40x10 frame rendered, only the size, the hint row or the `…` asserted | The min-size THEN clauses (`PAUSED`, crash message, `r`/`x` hints, `p pause`) are not asserted (W4) | WARNING |
| `tests/unit/recording-capture/recording-restart.test.ts` | 124-137 | `offsetMs: 2000`, `durationMs: 2000` | The fake clock never advances inside renew/launch, so a clock reset at the first fresh capture would also pass (S2) | SUGGESTION |
| `tests/unit/composition/recording-launch-restart.test.ts` | 59-70 | `live.stop()` before asserting the release counts | The `isClosed` subscriber path is masked by `stop()`'s `finally` (S3) | SUGGESTION |

**Assertion quality**: 0 CRITICAL, 2 WARNING. No tautologies, no ghost loops (every loop runs over a non-empty literal), and every empty-collection check has a non-empty companion.

#### Quality Metrics

**Linter**: ✅ No errors, no warnings (`pnpm lint:strict`)
**Type Checker**: ✅ No errors (`pnpm typecheck`)

#### Issues Found

**CRITICAL**
- C1. `openspec/changes/recording-restart-pause/apply-progress.md:1`: there is no "TDD Cycle Evidence" table (RED / GREEN / TRIANGULATE / SAFETY NET per task), which Strict TDD verification requires. RED is recorded only for A3-A7 and B3; C1-C5 and D1 have none. This is documentation only; no code defect is implied. Fix: add the table to apply-progress (and the Engram `sdd/recording-restart-pause/apply-progress`), honestly marking A1/A2 as refactors and E2 as characterization.

**WARNING**
- W1. `src/recording-capture/adapters/patchright-browser-session.ts:52` and `:132`: the `watchCrash` wiring for new pages and the first page has no behavioral test. Deleting either call keeps every test green, because `page-crash-watch.test.ts` calls `watchCrash` directly. The crash chain (adapter, run, view, TUI) is proven only segment by segment.
- W2. `tests/unit/composition/recording-controls-flow.test.ts:20`: task E2 (`tasks.md:121`) is checked but the test omits the confirm-free retry after `failNextLaunch` and the `page-crashed` -> `RecordingUpdateView.hasCrashedPage` step it lists.
- W3. `src/tui/domain/keymap.ts:99` against `specs/tui/spec.md:65` ("Confirm cancel"): on the restart confirm, unmapped keys are ignored and the confirm stays open, while the spec says any other key cancels and closes it. The spec contradicts itself (line 7: "other recording keys MUST be ignored until it is answered"), and `key-tables.ts:43` ("Anything but an explicit `y` means no") does not match `lookup`. Reconcile the spec wording (recommended: "`n`, Return or Escape cancel; other keys are ignored") or change the behavior.
- W4. `tests/unit/tui/recording-screen-pause.test.ts:111,139,150,158`: four min-size scenarios (Banner at the minimum size, Hints while recording at 40x10, Failure at the minimum size, Crash message at the minimum size) render the 40x10 frame without asserting their THEN clauses. Behavior is correct today (render probe) but a regression would go unnoticed.

**SUGGESTION**
- S1. `src/recording-capture/application/recording-session.ts:129-131`: a stop, discard or Ctrl+C that arrives during a restart still renews (copies a real profile again) and launches a browser only to close it. Check `this.outcome !== null` before `renew()` and before `launchSession`.
- S2. `tests/unit/recording-capture/recording-restart.test.ts:124`: advance the fake clock inside the fake renewer or launcher so the test pins "the clock restarts at launch" (D3).
- S3. `tests/unit/composition/recording-launch-restart.test.ts:59`: wait for the release with `vi.waitFor` before calling `stop()`, as `recording-launch-server-trust.test.ts:91` does.
- S4. `src/recording-capture/application/timeline-pause.ts:84`: the gate is evaluated when a signal is applied. A non-hover signal received during the pause but delivered by the adapter queue after the resume is recorded. This is accepted by D12/D13 and unlikely; consider gating queued signals on `receivedAt < resumedAtMs`, or document it.
- S5. `src/tui/render/screens/recording-screen.ts:37`: after a failed restart the header still reads `● REC` although no browser is recording. While paused, the crash notice still says "pause and start over".
- S6. `src/composition/renewable-plan.ts:34`: `renew` does not re-check `isReleased` after `forRecording` resolves. This is unreachable today (release always follows the awaited restart), but the check would keep the exactly-once invariant local.

#### Verdict

**FAIL**. The single blocker is the missing Strict TDD evidence table (C1). There is no behavioral CRITICAL. The run, composition and TUI implement the owner's pause-first key map, restart with the full setup, and the pause semantics, and all change tests and static gates pass. After C1 is fixed, the 4 warnings are test and spec hygiene.

## Remediation

| Finding | Fix | Commit |
|---------|-----|--------|
| C1 (CRITICAL) | "TDD Cycle Evidence" table added to `apply-progress.md`; RED marked "Not observed" for T1, A1, A2, E2 and "Not recorded" for B1, B2, C1-C3, C5, D1 | faa0598 |
| W1 | `patchright-browser-session.test.ts` drives the session with a fake context and pages; removing either `watchCrash` call fails a test (checked by deleting each call) | 4152fe9 |
| W3 | The restart confirm ignores other keys, like the discard confirm. `specs/tui/spec.md` reworded (cancel is `n`, Return, Escape; other keys ignored; new scenario) and the misleading keymap test title renamed | 6af0bcf |
| W4 | The 40x10 cases assert rendered text: `PAUSED`, the recording hints, the failure start with `r try again` and `x discard`, the crash message with the hints | 5d46eed |
| W2 | `recording-controls-flow.test.ts` adds restart failure plus confirm-free retry (`failNextLaunch`) and `page-crashed` -> `hasCrashedPage` | 4c10b0a |

Not applied: S1 (stop during restart skips renew) changes behavior and needs its own task; S2-S6 are non-trivial or accepted by design (D12/D13). Remediation commits run on the same candidate, so a re-verify should confirm C1.
