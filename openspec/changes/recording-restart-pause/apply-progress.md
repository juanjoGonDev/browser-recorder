# Apply progress: recording-restart-pause

## WP0 and WP1 (done)

- T0.1 done (commit `docs: reconcile restart and pause specs with the design`). Added R9 (owner key map: while recording `p s x`; while paused `p` continue, `r` start over with y/n, `s`, `x`; crash notice says to pause and start over) to proposal, both specs, design (D17, TUI keys) and tasks (C1/C3/C5, E3).
- T1.1-T1.5 done (commit `refactor: freeze contracts for recording restart and pause`).
  - `LaunchTargetRenewer` port; `renewer` required in `StartRecordingDeps`; `recording-launch.ts` passes a stub `notYetRenewable` (rejects `not implemented`, replaced in B3).
  - `PageCrashSignal` in `SessionSignal`; `RecordingRun.handle` ignores it (replaced in A7).
  - `RecordingUpdate`/`RecordingUpdateView` gain `isPaused`, `hasCrashedPage` (constant false until A5/A7); `LiveRecording`/`LiveRecordingView` gain `restart/pause/resume` (RecordingRun stubs throw `not implemented`, replaced in A5/A6); `RecordingScreen` new fields with defaults in `recordingStarted`; `recording-views.ts` maps and passes through.
  - Rig `tests/support/recording-run-rig.ts` (`begin`, `createFakeBrowser`, `createFakeLauncher`, `createFakeRenewer`); `recording-session.test.ts` migrated (real path is `tests/unit/recording-capture/`, not `tests/recording-capture/`). The "recording repository spy" is the existing `saves` array via the sink; no separate class was added.
  - `tui-fixtures.ts`: `recordingScreen`, `recordingUpdateView`; TUI tests migrated; `FakeLiveRecording` gains counters and `restartError`.
  - Contract smoke test added to `tests/unit/shared/contract-types.test.ts`.
- Note for later packages: real test paths are `tests/unit/...` and `tests/integration/...`. `tests/integration/composition/production-services.test.ts` fails in this worktree only because the folder is named `recording-controls` (pre-existing, unrelated).
- Checks run: touched unit/integration tests, typecheck, lint:strict, deps:check, deadcode, format:check all green.

## WP-A (done, merged)

- A1-A7 on `feat/capture-restart-pause` (A1 save queue, A2 session capture, A7 crash notice, A3 `reconcilePages`, A4 `timeline-pause`, A5 pause/resume, A6 restart). Tests under `tests/unit/recording-capture/`.
- Deviations (recorded in the Reconciliation table R10-R14): contracts split into `recording-contracts.ts`; reconcile lives in `resumeTimeline`; reconciled new tab is `page-opened` (`about:blank`) then `goto`; `durationMs` is 0 and pause/resume are no-ops while there is no browser; the 14000 ms scenario corrected to 9000 ms. A1/A2 extractions were written test and implementation together; A3-A7 RED was watched.

## WP-B (done)

- B1 `createRenewablePlan` (holder with `renew`/`release`, choice kept from the first plan). B2 `explainLaunchFailure` hook wraps restart errors.
- B3 (`feat: wire restart renewal into the recording launch`): `recording-launch.ts` builds the holder from the first plan, passes it as `renewer`, passes `explainLaunchFailure` with the first launch's platform hint, and the final `release` restores the CA list once and releases the held plan once (also from the failed-restart end). RED: `tests/unit/composition/recording-launch-restart.test.ts` (10 tests, all failed with `not implemented`).
- R6 reconciled (R15): a failed restart's plan is held until the next `renew` or the final `release`; the spec now says "no later than the next restart or the end of the run, exactly once".

## WP-C (done, merged)

- C1-C5 on `feat/tui-restart-pause` (new `recording-intents.ts`, `recording-banners.ts`; tests in `tests/unit/tui`). Paused hint labels shortened (`s save`, `x drop`); failed-restart hints `r try again`, `x discard`; crash notice yields to the confirm/failure banner at 40x10.

## WP-D (done, merged)

- D1 `watchCrash` in `src/recording-capture/adapters/page-crash-watch.ts`, wired for the first page and `context.on('page')`. Headless integration dropped (no crash event for `chrome://crash`, CDP `Page.crash` hangs); unit test with a fake page (R16).

## WP-E (done)

- E1 merges done before this phase (b44119f).
- E2 `tests/unit/composition/recording-controls-flow.test.ts`: record, pause, navigate while paused, resume (`goto` reconcile), restart (empty draft, second plan), stop; asserts the saved recording. Characterization at the seam (green on first run because the packages already existed).
- E3 README: usage step 2 and Recording key row (recording, paused, failed restart, PAUSED banner, crash notice).
- E4 Reconciliation R10-R16 added to `tasks.md`; specs and design reworded.
- E5 Checks green: typecheck, lint:strict, format:check, deps:check, deadcode, `pnpm vitest run tests/unit`.

## TDD Cycle Evidence

Honest record reconstructed from git history, the test files and the Engram topics `sdd/recording-restart-pause/apply-progress-wp-a|wp-b|wp-c|wp-d`. "Observed" means a RED run was narrated at the time. "Not observed" means no RED run was recorded; it is not claimed. Safety net: the modified test files were migrated to the new rigs and no `it` or `expect` was removed (checked by the verify phase).

| Task | Commit | Test file(s) | RED | GREEN | Triangulation | Notes |
|------|--------|--------------|-----|-------|---------------|-------|
| T0.1 | f6b0109 | none (docs) | n/a | n/a | n/a | Spec/design reconciliation only. |
| T1.1-T1.5 | 377f3cb | `tests/unit/shared/contract-types.test.ts`, migrated `recording-session.test.ts`, TUI fixtures | Not observed | Pass | Single smoke case | Contract freeze: stubs throw `not implemented`; the contract smoke test was written with the types. |
| A1 | f06896a | `save-queue.test.ts` | Not observed (module absent when test and implementation were written together) | Pass | Several cases | Refactor extraction, no behavior change. |
| A2 | 805eab2 | `session-capture.test.ts` | Not observed (same as A1) | Pass | Several cases | Refactor extraction, no behavior change. |
| A3 | f027f76 | `reconcile-pages.test.ts` | Observed (WP-A: "A3-A7 RED watched") | Pass | Multiple page-set cases | |
| A4 | 419f593 | `timeline-pause.test.ts` | Observed | Pass | Gate, clock and stale-hover cases | |
| A5 | 4a8793b | `recording-pause.test.ts` | Observed | Pass | Pause, resume, no-op, summed pauses | |
| A6 | d8903b4 | `recording-restart.test.ts` | Observed | Pass | Success, failure, release cases | |
| A7 | 5b6bc25 | `recording-crash.test.ts` | Observed | Pass | Crash notice cases | |
| A8 | merge commits | none | n/a | Pass | n/a | Commit grouping and checks only. |
| B1 | 15692f7 | `renewable-plan.test.ts` | Not recorded | Pass | Renew, retry, release, idempotent release | WP-B notes do not record a RED run. |
| B2 | dab509a | `recording-views` tests | Not recorded | Pass | Mapping and explain hook | Same as B1. |
| B3 | b2e5562 | `recording-launch-restart.test.ts` | Observed (10 tests failed with `not implemented`) | Pass | 10 cases | |
| C1 | 05aa7f0 | `keymap-recording-pause.test.ts` | Not recorded | Pass | Per-state key cases | WP-C notes record only the green gates. |
| C2 | 6511ad0 | `reduce-recording-pause.test.ts` | Not recorded | Pass | Several reducers | Same as C1. |
| C3 | 6065663 | `recording-screen-pause.test.ts` | Not recorded | Pass | Banner, hints, failure, crash | Same as C1. |
| C4 | c93bca2 | existing TUI controller tests | n/a (refactor) | Pass | n/a | Refactor, tests unchanged. |
| C5 | c44ac34 | `recording-flow-restart.test.ts` | Not recorded | Pass | Retry, confirm, discard | Same as C1. |
| C6 | merge commits | none | n/a | Pass | n/a | Checks only. |
| D1 | 3382aa2 | `page-crash-watch.test.ts` | Not recorded | Pass | Crash and no-crash cases | Adapter wiring test added in the remediation (see verify-report). |
| E1 | b44119f | none | n/a | Pass | n/a | Merges only. |
| E2 | 5752e5c | `recording-controls-flow.test.ts` | Not observed (characterization, green on first run because the packages already existed) | Pass | Single end-to-end case | Extended in the remediation with restart failure plus retry and the crash view. |
| E3-E4 | 12f741d | none (docs) | n/a | n/a | n/a | README and spec sweep. |
| E5 | n/a | none | n/a | Pass | n/a | Checks only. |
