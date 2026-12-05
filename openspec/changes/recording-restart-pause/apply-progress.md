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
