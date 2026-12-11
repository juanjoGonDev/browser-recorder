# Tasks: Restart and pause while recording

Change: `recording-restart-pause`. Delivery: ONE pull request, work packages are commit groups (AGENTS.md: no line budget, no splitting for diff size). Strict TDD on every behavior task: RED (failing test, watched failing for the right reason), GREEN (minimum code, then a second triangulating case), REFACTOR (tests green after each step). Local verification per task: only the touched test files (`pnpm vitest run <files>`) plus `pnpm typecheck`, `pnpm lint:strict`, `pnpm deps:check`, `pnpm deadcode` on touched code. Full `pnpm quality`, `pnpm test:coverage` and `pnpm build` run in CI only (owner decision). No version bump (0.3.0 unreleased vs v0.2.0). Tests never open headed browsers (`BROWSER_RECORDER_HEADLESS=1`). Never read or write real browser profiles.

## Reconciliation (spec vs design; design wins for frozen contracts)

| # | Spec said | Design says (wins) | Fix location |
|---|---|---|---|
| R1 | TUI "Restart progress and failure": `s` saves the empty snapshot after a failed restart. Capture "Restart failure state": "A stop in the failed state saves the empty snapshot as a recording" | After a failed restart the TUI offers only `r` (retry) and `x` (discard); `s` is NOT offered. `stop()` still works on the run (Ctrl+C saves the empty recording, design Open Questions) | tui spec: remove the `s` sentence and keep hints `r`, `x` only; capture spec: reword to "the TUI offers no stop key; `stop()` (Ctrl+C) still saves the empty snapshot and ends" |
| R2 | Stale hovers: "Hovers that the page traced before the resume MUST NOT be stored" (hover-only already) and pause requirement lists hovers among dropped DOM signals | Drop applies ONLY to `hover` events, when `receivedAt - ageMs < resumedAtMs` (D12); other kinds keep their late reports | capture spec: state "only `hover` events are dropped by age; other kinds are never dropped by age" |
| R3 | Dialogs while paused: answerable, nothing appended | A dialog answer is recorded only when its opening action was recorded. An answer to a dialog opened by an omitted paused action remains omitted even if its timer fires after resume; a dialog opened by a recorded pre-pause action may still be recorded after resume (D13) | capture spec: distinguish dialog cause, not only answer time |
| R4 | TUI "Retry from the failure": `r` then `y` requests one new restart | Retry after a failure has NO confirm: `r` retries at once (D4, nothing left to lose) | tui spec: scenario becomes "`r` requests one new restart without a confirm"; keys-by-state: failed `r x` |
| R5 | Capture "Certificate trust and plan release per run": CA restore "when the run ends ... or failure to recover" | CA is trusted once before the first launch and restored once by the final `release`, including when the run ends from the failed-restart state (D7). Add a scenario "Stop/discard from the failed state restores once and releases the last plan once" | capture spec scenario added; no design change |
| R6 | Capture "Restart failure state": "The failed attempt MUST release the profile copy it made" | D6: `renew` quietly releases the current plan before planning; a failed launch leaves the new plan held by the holder until the next `renew` or `release` (released exactly once either way). Spec wording kept, but verify via the holder: after a failed restart the plan is released at the latest by the next renew/release; the launch-failure path releases it immediately in `restart()` error handling | design wins on mechanism; spec scenario "Failed attempt releases its profile copy" verified through `renewable-plan` + `recording-launch-restart.test.ts` (task B3) |
| R7 | Spec scenario "Restart while paused / pause not available while restarting" | Compatible. In the failed state (browser null) `pause`/`resume`/`restart` while restarting are no-ops; `pause` in the failed state is a no-op (no browser) | no doc change; covered by test A6 |
| R8 | TUI elapsed: spec "clock near 00:00 after restart" | D16: elapsed shows 0 while restarting or after a failure | tui spec: add the sentence for the failed/restarting state |

| R9 | (owner correction) Spec/proposal/design offered `r` while recording, hints `p r s x` | While recording `p` pause, `s`, `x`; `r` NOT available. While paused `p` continue, `r` start over (y/n confirm), `s`, `x`. Crash notice says to pause and start over or stop and save. After a successful restart the run is unpaused; after a failed restart `r` retries (no confirm) and `x` discards. The run's `restart()` stays callable in any state (UI gating only) | proposal scope 1/6 and success criteria, tui spec (keys, hints, confirm, crash), capture spec (restart requirement note), design D17 and TUI keys, tasks C1/C3/C5 |

| R10 | Design file list: `recording-session.ts` holds the contracts | Contracts moved to `recording-capture/application/recording-contracts.ts`; `recording-session.ts` re-exports them (no circular import rule) | design file table (done) |
| R11 | Reconcile in `SessionCapture`; new page `page-opened` plus `goto` | Reconcile lives in `resumeTimeline`; a reconciled new tab is `page-opened` with `about:blank` then `goto` to its URL (when not blank) | spec "Resume reconciles the pages", design D11 (done) |
| R12 | `durationMs` frozen/updated by clock only | `durationMs` is 0 while there is no browser (restarting or failed), so `stop()` after a failed restart saves duration 0; `pause`/`resume` are no-ops then | capture spec, design D11 (done) |
| R13 | Crash notice always visible; paused hints `s stop and save`, `x discard` | Crash notice yields to the confirm/failure banner at 40x10; paused hints shortened to `s save`, `x drop` | tui spec (done) |
| R14 | Scenario "Several pauses add up" said 14000 ms | Active time 2 + 5 + 2 s = 9000 ms | capture spec (done) |
| R15 | R6: failed launch plan released at restart error | Holder keeps the failed plan until the next `renew` or the final `release` (exactly once); spec reworded to "no later than the next restart or the end of the run" | capture spec (done) |
| R16 | D1 headless `chrome://crash` integration test | Dropped: no crash event in headless, CDP `Page.crash` hangs; unit test with a fake page `crash` event | design test table (done) |

Pause/crash/keys-by-state otherwise agree.

---

## WP0 - Docs reconciliation (sequential, first, tiny)

- [x] **T0.1** Fix spec delta files to match the design (R1-R9 above).
  Files: `openspec/changes/recording-restart-pause/specs/recording-capture/spec.md`, `specs/tui/spec.md`. Rewrite the scenarios named in the table; no code. Satisfies: consistent verify inputs. Check: grep shows no remaining "saves the empty snapshot" for the TUI `s` key and no "`r` and then `y`" retry scenario.

## WP1 - Shared contracts and test rigs (sequential, MUST land before any parallel package)

All type-only or test-support changes; they compile with no behavior. TDD note: types are exercised by the first RED test of each consuming package; this package adds only the rigs plus one smoke test per rig so the rigs themselves are proven.

- [x] **T1.1** Port `LaunchTargetRenewer`.
  Create `src/recording-capture/application/ports/launch-target-renewer.ts` (`interface LaunchTargetRenewer { renew(): Promise<LaunchTarget> }`, import `LaunchTarget` from the existing launcher port). Add `renewer: LaunchTargetRenewer` to `StartRecordingDeps` in `src/recording-capture/application/recording-session.ts` (type only, wire as required field; update the existing callers/tests via the rig, T1.4). Satisfies: restart requirement (D1).
- [x] **T1.2** `PageCrashSignal` in `SessionSignal`.
  Modify `src/recording-capture/application/ports/browser-launcher.ts`: `interface PageCrashSignal { kind: 'page-crashed'; pageId: PageId }`, `SessionSignal = PageSignal | CertificateRequestSignal | PageCrashSignal`. Fix exhaustive switches that now fail typecheck with a no-op passthrough (the real handling lands in A7). Satisfies: Page crash signal (D14).
- [x] **T1.3** View/state contract fields.
  - `RecordingUpdate += { isPaused: boolean; hasCrashedPage: boolean }`, `LiveRecording += { restart(): Promise<void>; pause(): void; resume(): void }` (in `recording-session.ts` type exports; implementations in `RecordingRun` are stubbed to throw `not implemented` ONLY until A5/A6 and must be replaced there).
  - `src/tui/domain/app-views.ts`: `LiveRecordingView += restart/pause/resume`, `RecordingUpdateView += isPaused, hasCrashedPage`.
  - `src/tui/domain/app-state.ts`: `RecordingScreen += pausedAtMs: number | null; isConfirmingRestart: boolean; isRestarting: boolean; restartError: string | null; hasCrashedPage: boolean`.
  - `src/composition/recording-views.ts`: map new fields and pass-throughs minimally (real mapping tested in B2).
  Satisfies: contract freeze so A, B, C, D have disjoint files.
- [x] **T1.4** Test rig and fixtures.
  - Create `tests/support/recording-run-rig.ts`: move the `begin()` harness out of `tests/recording-capture/application/recording-session.test.ts` (672 lines, cap 800) and add `createFakeLauncher` (records launches, scripted `failNextLaunch`, per-session fake `BrowserSession` with emit/close/dialog log), a fake `LaunchTargetRenewer` (counts renews, scripted failures) and a recording repository spy. RED: `tests/support/recording-run-rig.test.ts` is not allowed (support files are not tests); instead the existing `recording-session.test.ts` is rewritten to use the rig and must stay green (refactor-only, behavior unchanged).
  - `tests/support/tui-fixtures.ts`: add builders `recordingScreen(overrides)` and `recordingUpdateView(overrides)` with the new fields; migrate literal `RecordingScreen`/`RecordingUpdateView` objects in existing TUI tests to the builders (needed to keep typecheck green).
  - `tests/support/fake-app-services.ts` (or the TUI fake live recording): `FakeLiveRecording += restart/pause/resume` call counters and `restartError`.
  Run: `pnpm vitest run tests/recording-capture/application/recording-session.test.ts tests/tui` then `pnpm typecheck`, `pnpm lint:strict`, `pnpm deps:check`.
- [x] **T1.5** Commit group "contracts and rigs". Merge to main worktree before spawning parallel worktrees (AGENTS.md: contract changes only on the main worktree, own commit).

## Parallel packages (each in its own worktree `../browser-recorder-worktrees/<name>`, branch `feat/<name>-<slug>`, after WP1 is merged; merge back with `git merge`)

File sets are disjoint. Dependencies: A, C, D depend only on WP1. B tasks B1-B2 depend only on WP1; B3 (integration through `recording-launch`) depends on A being merged. E depends on all.

### WP-A - recording-capture domain and application (parallel-safe; strictly sequential inside the package)

Files owned: `src/recording-capture/domain/reconcile-pages.ts`, `src/recording-capture/application/{save-queue,session-capture,timeline-pause,session-timeline,recording-session}.ts` and the matching tests under `tests/recording-capture/`.

Lint plan up front: `RecordingRun` is ~275 lines, so A1 and A2 extract before any new behavior (300-line cap, 40-line functions, complexity 10, 3 params).

- [x] **A1** Extract `SaveQueue` (refactor, no behavior change).
  RED: `tests/recording-capture/application/save-queue.test.ts` (top-level `describe('SaveQueue')`): `schedule` debounces to one save (250 ms fake clock), two schedules inside the window save once with the latest take; `cancel()` drops a pending save; `idle()` resolves after an in-flight save; saves never overlap (second waits); `saveNow(recording)` bypasses the debounce and is awaited. GREEN: create `save-queue.ts` (`schedule(take)`, `cancel()`, `idle()`, `saveNow(recording)`), wire into `RecordingRun`. REFACTOR: delete the old save fields. Run `recording-session.test.ts` unchanged and green.
- [x] **A2** Extract `SessionCapture` (refactor, no behavior change).
  RED: `session-capture.test.ts`: `apply(signal)` returns `CaptureChange` (`'requests'` for a certificate request, `'timeline'` for an event, `'none'` for dropped, `'ended'` for last page closed / browser closed); `answerDialog(answer, nowMs)` clears the prompt and returns `'timeline'`; pending dialog and certificate request tracker live inside the capture; `elapsedMs(nowMs)` matches today's formula. GREEN: create `session-capture.ts` holding timeline, pending dialog, certificate requests; `RecordingRun` delegates and maps `CaptureChange` (`requests` -> save, `notice` -> publish, `timeline` -> save+publish, `ended` -> end()). REFACTOR: shrink `RecordingRun` well below 300 lines. Run `recording-session.test.ts`, `session-timeline*.test.ts`.
- [x] **A3** `reconcilePages` (pure domain).
  RED: `tests/recording-capture/domain/reconcile-pages.test.ts`: URL changed -> one `goto` to the last URL (2 navigations -> one goto); new page -> `page-opened` (`cause: 'user'`) plus `goto` only when URL is not `about:blank`; closed page -> `page-closed`; opened then closed -> nothing; unchanged -> `[]`; closings come last; every event carries the resume offset. GREEN: create `domain/reconcile-pages.ts` with `PageStates`, `reconcilePages(recorded, current, offsetMs)`. Triangulate with two pages. No IO.
- [x] **A4** `timeline-pause.ts` (gate, clock, stale hover).
  Modify `session-timeline.ts`: add `pause`, `resumedAtMs` to `Timeline`; export `offsetFor`, `withEvents`. RED: `tests/recording-capture/application/timeline-pause.test.ts`: `pauseTimeline` freezes `pausedAtMs` and captures `recordedPages`; idempotent (second pause no change); `resumeTimeline` moves `t0` forward by paused time (30 s pause adds no gap; two pauses of 10 s and 20 s with 5 s active plus 2 s each side give `durationMs` 14000 via `elapsedMs`); `elapsedMs(t, now)` uses `pausedAtMs` while paused; `applyGatedSignal` drops DOM signals without touching `lastActionAtMs`; navigation/page-opened/page-closed go through `applySignal` but `events` and `lastOffsetMs` are restored; a hover with `receivedAt - ageMs < resumedAtMs` is dropped while a click is not (R2); no `wait-for-url` after a paused click; closing the last page while paused still ends. GREEN: create `timeline-pause.ts` (`pauseTimeline`, `resumeTimeline`, `applyGatedSignal`, `elapsedMs`). Triangulate the clock with a second pause cycle.
- [x] **A5** `SessionCapture.pause/resume` and `RecordingRun.pause/resume`.
  RED: `tests/recording-capture/application/recording-pause.test.ts` (uses the WP1 rig): no events and no draft write while paused; pause/resume idempotent; resume appends reconciliation events via A3 at the resume offset then saves; `update.isPaused` flips; stop while paused gives `durationMs` frozen at the pause start; browser closed while paused ends complete with frozen `durationMs`; certificate request while paused is still collected and saved; dialog answered while paused is answered in the browser and records nothing and is not deferred (R3), a dialog opened while paused by a recorded pre-pause action and answered after resume IS recorded, while a dialog opened by an omitted paused action remains omitted after resume; `schemaVersion` stays 2 and event fields unchanged; pause/resume are no-ops after the end. GREEN: `SessionCapture.pause(nowMs)`/`resume(nowMs)` and `RecordingRun` methods; remove the T1.3 stub.
- [x] **A6** `RecordingRun.restart` (launchSession shared, D3, D4, D5).
  Modify `recording-session.ts`: `launchSession(deps, request)` shared with `startRecording`, `attach(session)` with `this.browser === session` listener guard, `restart()`. RED: `tests/recording-capture/application/recording-restart.test.ts`: order of effects (detach old browser, cancel+await saves, quiet close, fresh capture, awaited empty-snapshot save, publish, `renew()`, launch with same request and new target, fresh capture again, attach, publish); keeps slug/name/start URL/browser/profile mode/`createdAt`; empty draft on disk before any new event; timeline/pending dialog/certificate requests and tracker reset (same origin saved again); clock restarts at launch (first event ~2 s, immediate-stop `durationMs` ~2 s); restart while paused ends unpaused; empty start URL opens blank page; certificate not unlocked again (renewer reused, vault untouched); stale browser signals ignored after restart; no-op after end; reuses a call already running; `stop()`/`discard()` wait for a running restart; launch failure: `restart()` rejects, `browser = null`, draft stays empty, no auto retry, `update` reports not paused and no crash; retry succeeds clears failure; retry fails again keeps exactly one attempt per call; five failures then a sixth is attempted without delay; discard after failure deletes draft; `stop()` after failure saves the empty snapshot (Ctrl+C path, R1) and ends. GREEN: implement. REFACTOR: extract helpers so every function stays at most 40 lines and file at most 300 (move launch helpers to a sibling file if needed).
- [x] **A7** Crash notice in `SessionCapture` (D14).
  RED: `session-capture.test.ts` additions: `page-crashed` signal sets `hasCrashedPage`, returns `'notice'`, never reaches the timeline; second crash keeps it; notice survives events and time; other pages keep capturing; crash while paused reports the notice and stores nothing; cleared by restart (also a failed one), stop and discard; `RecordingUpdate.hasCrashedPage` published. GREEN: implement, remove the T1.2 passthrough.
- [x] **A8** Commit groups (design order): (1) A1+A2 extractions, (2) A7 crash, (3) A3+A4+A5 pause, (4) A6 restart. Run touched tests + typecheck/lint/deps/deadcode.

### WP-B - composition (parallel-safe with A, C, D for B1-B2; B3 after A merges)

Files owned: `src/composition/{renewable-plan,recording-launch,recording-views}.ts` and tests under `tests/composition/`. Does not touch `src/recording-capture/` or `src/tui/`.

- [x] **B1** `renewable-plan.ts` (D6).
  RED: `tests/composition/renewable-plan.test.ts`: `renew()` quietly releases the current plan then calls `planner.forRecording(current.choice)` (not the form choice, stored browser change ignored); returns the new `LaunchTarget`; `release()` releases the current plan exactly once and is idempotent; `renew()` after `release()` rejects; a failed `forRecording` leaves nothing held and the next `renew` works; copy-of-real profile is copied again each renew; plans created = N+1, each released exactly once. GREEN: implement the holder implementing `LaunchTargetRenewer`.
- [x] **B2** `recording-views.ts` mapping.
  RED: extend the existing recording-views test (or new `recording-views.test.ts`): `isPaused` and `hasCrashedPage` mapped from `RecordingUpdate`; `restart`, `pause`, `resume` pass through to the live recording; restart errors wrapped with `explainLaunchFailure` (locked profile message visible, no secrets, no real-profile path beyond existing messages). GREEN: implement.
- [x] **B3** `recording-launch.ts` wiring (depends on A6 merged).
  RED: `tests/composition/recording-launch-restart.test.ts` through `app-services-rig` (`createFakeProfiles`, `failNextPrepare`, `failNextLaunch`): restart passes the renewer and reuses the prepared certificate; CA list trusted once before the first launch and restored exactly once after the last browser closed across two restarts then stop; discard after a restart restores once and releases the last plan once; browser closing by itself after a restart does the same; ending from the failed-restart state (stop via Ctrl+C or discard) restores once (R5); failed attempt's profile copy released (R6); two plans for one restart each released once; a never-restarted certificate recording behaves as before (`recording-launch-server-trust.test.ts` stays green). GREEN: build the `RenewablePlan` in `recording-launch.ts`, pass `renewer`, `release` reads the current plan, restart hook wraps errors.

### WP-C - TUI (parallel-safe; depends only on WP1)

Files owned: `src/tui/**`, `tests/tui/**` and `tests/support/tui-fixtures.ts` additions beyond WP1. Lint plan: `tui-controller.ts` is at 288 lines, so C4 extracts first; keep `recording-screen.ts` under 300 by splitting banner/notice helpers into a sibling file.

- [x] **C1** Keymap and intents.
  RED: `tests/tui/domain/keymap.test.ts`: on the recording screen while recording `p` -> `toggle-pause`, `r` -> nothing, `s` stop, `x` discard-confirm; while paused `p` -> `toggle-pause`, `r` -> `request-restart`, `s`, `x` (R9); while `isConfirmingRestart` or `isConfirmingDiscard` only `y`/`n`/Escape/other cancel; after failure (`restartError !== null`) only `r` (retry, direct) and `x`; while `isRestarting` or stopping nothing maps. GREEN: `intent.ts`, `keymap.ts`.
- [x] **C2** Actions and reducers.
  RED: `app-reducer.test.ts`/reduce-recording tests: `request-restart` sets `isConfirmingRestart`; `cancel-restart` clears it with events/clock/pause unchanged (also while paused); `recording-restarting` sets `isRestarting`, clears confirm and timeline, `startedAtMs` reset; `recording-restarted` clears failure, crash notice and pause, resets clock; `recording-restart-failed{message}` sets `restartError`, `isRestarting` false, stays on recording screen; update with `isPaused` transitions sets `pausedAtMs` and resume moves `startedAtMs` forward (D16); `hasCrashedPage` follows the update; stop/discard unchanged; no screen navigation on any restart action. GREEN: `app-action.ts`, `reduce-recording.ts`, `app-reducer.ts`, `app-state.ts` defaults.
- [x] **C3** Render.
  RED: `tests/tui/render/recording-screen.test.ts`: header `PAUSED` instead of `● REC`; elapsed frozen over 30 s of frames, continues after resume (~00:07); restart confirm line with consequence text and `[y/N]`, whole at 40x10; restarting banner with empty timeline; failure banner with wrapped message (cut with last row ending `…` when it does not fit; body not taller than frame at 40x10); crash notice names the crash and suggests pausing to start over or `s` (R9), stays with events listed; hints per state (recording `p s x` with `p` reading `pause`; paused `p` reads `continue`, `r` reads `start over`; failure `r` `x` only, per R1; fits 40 columns without dropping `s`/`x`); elapsed 0 while restarting or failed; render purity (two renders equal). GREEN: `recording-screen.ts` (+ helper file for banners/notices if needed).
- [x] **C4** Controller extraction (refactor first, no behavior change).
  Create `src/tui/application/recording-intents.ts` and move the recording handlers out of `tui-controller.ts`; `tui-controller.test.ts` and `recording-flow.test.ts` stay green.
- [x] **C5** Flow and routing.
  RED: `recording-flow.test.ts`, `tui-controller.test.ts` (use `FakeLiveRecording`): `togglePause` calls `pause` or `resume` by state and syncs the clock first; `requestRestart` opens the confirm (only paused or after a failure, R9); `answerRestart(true)` dispatches `recording-restarting`, calls `restart()` once, then `recording-restarted`; rejection dispatches `recording-restart-failed` with the message and the screen stays; `r` after a failure retries without a confirm (R4); `y` while restart confirm routes to `answerRestart`, `y` while discard confirm routes to `answerDiscard`; keys ignored while restarting/stopping; discard from failure returns to the library; stop after a restart saves and shows the library; no password prompt or form shown on restart. GREEN: `recording-flow.ts`, `screen-router.ts`, `tui-controller.ts`.
- [x] **C6** Commit group "tui": run `pnpm vitest run tests/tui` plus typecheck/lint/deps/deadcode.

### WP-D - page-crash adapter and integration (parallel-safe; depends only on WP1)

Files owned: `src/recording-capture/adapters/patchright-browser-session.ts` (and sibling wiring if needed), `tests/recording-capture/adapters/patchright-browser-session.test.ts`.

- [x] **D1** `watchCrash(page, life)`.
  RED (headless integration, Vitest sets `BROWSER_RECORDER_HEADLESS=1`): navigating a page to `chrome://crash` emits one `page-crashed` signal with that page's id through the session's signal hub; a second page and a page opened later are watched too; other pages keep emitting normal signals; no signal after the session is closed (closing guard); no new window opens headed. Also a unit-level check with a fake page `crash` event if the headless crash is flaky (skip the Chromium case, never the unit). GREEN: add `watchCrash` called for every page (first and `context.on('page')`), emitting through the existing queue. No change to `.dependency-cruiser.json`.

## WP-E - Integration, docs and final checks (sequential, after A-D are merged)

- [x] **E1** Merge worktrees into the main worktree (`git merge` each branch, verify merged files exist, `git worktree remove`, `git branch -d`). Re-run all touched test files together (`pnpm vitest run tests/recording-capture tests/composition tests/tui`) and the B3 tests.
- [x] **E2** End-to-end wiring check: add one test in `tests/composition/` through `app-services-rig` + `FakeLiveRecording`-free path that presses nothing but calls the real views: pause, resume, restart (confirm-free retry after `failNextLaunch`), page-crashed notice reaches `RecordingUpdateView.hasCrashedPage`. RED first against the merged tree.
- [x] **E3** `README.md`: Recording step 2 text and the `Recording` key row: `p` pause/resume, `r` start over while paused (asks `[y/N]`), `s` stop and save, `x` discard (asks `[y/N]`); note that after a failed restart `r` retries and `x` discards. Keep all wording English.
- [x] **E4** Final spec/doc sweep: confirm `proposal.md`, both delta specs and `design.md` agree after T0.1; record any further reconciliation in apply-progress. No `SECURITY.md` change (Threat Matrix N/A: no new command, argument, env var, executable resolution or VCS automation).
- [x] **E5** Per-touched-file local checks: `pnpm typecheck`, `pnpm lint:strict`, `pnpm deps:check`, `pnpm deadcode`, `pnpm format`. The full `pnpm quality`, `pnpm test:coverage`, `pnpm build` are left to CI. Push only when the owner asks (AGENTS.md); no tags, no version bump.

## Dependency summary

WP0 -> WP1 -> { A, B(B1,B2), C, D } in parallel -> B3 (needs A) -> E. Inside A: A1 -> A2 -> {A3 || A4} -> A5 -> A6; A7 can follow A2 anywhere before A8. Inside C: C4 first, then C1 -> C2 -> C3 -> C5.

Suggested parallel waves (pool = `min(floor((freeRAM_GB - 2) / 1.5), cpuCores - 2)`, measure right before each wave, taper per 5h usage): wave 1 = A, C (largest); wave 2 = B1-B2, D if the pool is small; otherwise run all four together.

## Review Workload Forecast (informational; no budget applies)

| Package | Est. changed lines (src + tests) | Parallel? |
|---|---|---|
| WP0 spec fixes | 60 | no |
| WP1 contracts and rigs | 350 | no |
| A recording-capture | 1500 | yes |
| B composition | 450 | yes (B3 after A) |
| C TUI | 1100 | yes |
| D crash adapter | 120 | yes |
| E integration and README | 150 | no |
| Total | ~3700 | |

Single PR, six commit groups per the design (extractions, crash, pause, restart in application and composition, TUI, README and specs) plus the contracts commit on top of WP0.
