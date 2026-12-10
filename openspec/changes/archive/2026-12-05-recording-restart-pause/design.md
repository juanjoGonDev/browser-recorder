# Design: Restart and pause while recording

## Technical Approach

Restart, pause and the crash notice all live in `recording-capture/application`. `RecordingRun` stays the `LiveRecording` facade. It owns the browser, the outcome and the listeners, and hands the capture work to two new collaborators so it stays under the 300-line cap. Restart reaches the composition only through a new port that renews the launch target. Pause is a pure gate over `Timeline`. A crash is a new session signal. There is no schema change and no new event kind.

## Architecture Decisions

| # | Topic | Choice | Rejected (why) |
|---|---|---|---|
| D1 | Relaunch port | `LaunchTargetRenewer` in `application/ports/launch-target-renewer.ts`: `renew(): Promise<RenewedLaunchTarget>` returns the new target with its warnings, and `release(): Promise<void>` waits for the final plan cleanup. The run relaunches through the existing `BrowserLauncher` with the same request and the new target (`launchSession(deps, request)` is shared with `startRecording`) | A port that returns a `BrowserSession` (it would copy the launch options into the composition) |
| D2 | Run split | `SessionCapture` holds the timeline, pending dialog, certificate requests and crash flag, and a restart replaces it whole. `SaveQueue` takes over the debounced, one-at-a-time saves | Adding methods to `RecordingRun` (breaks the cap; a field-by-field reset can miss one) |
| D3 | Restart order | detach the old browser, cancel and await saves, close it quietly; fresh capture; publish the reset; **save the empty snapshot (awaited)**, so a failed save leaves subscribers already showing the reset; `renew()`; publish the renewed warnings; launch; fresh capture again (the clock restarts at launch); attach; publish | Resetting only after the launch (a failed restart would leave the old events in the draft) |
| D4 | Failure state | `restart()` rejects and the run stays open with `browser = null`. When the old browser fails to close, `relaunch()` rejects before the capture is replaced: the old events and their frozen duration stay, the run publishes them, and a later `stop()` saves them (the TUI offers `s` for that state only). Every later failure happens after the reset and leaves an empty live capture with duration 0. If saving the empty snapshot fails, renewal does not run and the old plan stays held until the next restart or the end of the run. `recording.json` is written before `script.mjs`, each replaced atomically: a failed `recording.json` write leaves the last successfully saved draft intact, while a failed `script.mjs` write leaves the empty `recording.json` beside the previous `script.mjs`. `r` repeats the same call without a confirm, `x` discards. No limit and no backoff | A failure flag in `RecordingUpdate` (the TUI already receives the rejection) |
| D5 | Concurrency | `restart()` does nothing once an outcome exists and reuses a call that is already running. `stop()` and `discard()` wait for a running restart. Each session's listener checks `this.browser === session`, so a stale browser cannot reach the timeline | Relying only on the adapter's closing guard |
| D6 | Plan holder | `composition/renewable-plan.ts` implements the port. `renew` quietly releases the current plan, then calls `planner.forRecording(current.choice)`. `release()` releases the current plan, and `renew` after `release` rejects. A copy-of-real profile is copied again on each restart | Planning again from the form choice (the stored browser could change) |
| D7 | Trust and tracker | The CA list is trusted once before the first launch and restored once by the final `release`. `present()` subscribes once. The saved-requests tracker resets because the empty snapshot goes through the same sink | Trusting again on each launch; a separate tracker-reset API |
| D8 | Pause gate | Pure functions in `application/timeline-pause.ts` over two new `Timeline` fields, `pause` and `resumedAtMs`. In-page capture is untouched | An in-page gate (multi-frame, coupled to CDP evaluate) |
| D9 | While paused | DOM signals and native dialog answers are dropped without changing any state, so `lastActionAtMs` is untouched. `navigation`, `page-opened` and `page-closed` still go through `applySignal`, but `events` and `lastOffsetMs` are put back afterwards. Closing the last page still ends the run | Ignoring navigation (resume could not reconcile) |
| D10 | Clock | Resume moves `t0` forward by the paused time. `elapsedMs(t, now)` uses `pause.pausedAtMs` while paused, so `durationMs` stays frozen on stop, on browser close and on SIGINT. `exit-after-saving.ts` does not change because it only calls `stop()` | A running total of paused time (two numbers to keep in sync) |
| D11 | Reconcile | Pure `reconcilePages(recorded, current, offsetMs): RecordingEvent[]` in `domain/reconcile-pages.ts`. An open page whose URL changed gets a `goto`. A new page gets `page-opened` (`cause: 'user'`, which replays as `newPage()`, URL `about:blank`), then a `goto` when its current URL is not `about:blank`. The reconcile runs inside `resumeTimeline` (`timeline-pause.ts`), not in `SessionCapture`. `pause`/`resume` are no-ops while there is no browser, and `durationMs` is 0 then. A page that closed gets `page-closed`. Closings come last, and all events carry the resume offset | Re-classifying buffered signals |
| D12 | Stale hovers | Drop a `hover` when `receivedAt - ageMs < resumedAtMs`. Only hovers carry an unbounded age | Applying it to every DOM kind (would drop real late reports) |
| D13 | Dialogs | A dialog answered while paused clears the prompt and records nothing. After resume, record the answer only when its opening action was recorded; an unrecorded paused action's dialog answer stays omitted so replay cannot answer an unrelated later dialog. A dialog opened during pause by a recorded pre-pause action may still have its answer recorded after resume | Deciding only by answer receipt and storing an orphaned answer for a paused click |
| D14 | Crash | `PageCrashSignal { kind: 'page-crashed', pageId }` joins `SessionSignal`. Like `certificate-requested`, it never reaches the timeline. `hasCrashedPage` stays set until a restart, stop or discard, and other pages keep capturing | A `PageSignal` variant (would need a timeline case) |
| D17 | TUI keys | While recording `p` pauses, `s` stops, `x` discards and `r` is NOT mapped; the owner pauses first to start over or continue. While paused `p` resumes (label `continue`), `r` asks to restart, `s`, `x`. A pending alert/confirm still allows `p` to toggle pause; a pending prompt uses `Ctrl+P` so text is not consumed. The run itself still accepts `restart()` in any state (UI gating only) | Offering `r` while recording (owner decision: pause first) |
| D15 | TUI confirm | `isConfirmingRestart` sits next to `isConfirmingDiscard`, and the router picks the flow method | A `confirming` union (16 call sites to change) |
| D16 | TUI clock | `RecordingScreen.pausedAtMs` follows the `update.isPaused` transitions, and resume moves `startedAtMs` forward. The flow syncs the clock before pause, resume and `recording-restarted`. Elapsed shows 0 while restarting or after a failure | Pause tracked only in the TUI (could drift from the run) |

## Data Flow

    key p/r -> recording-flow -> LiveRecordingView (recording-views) -> RecordingRun
      pause/resume -> SessionCapture -> timeline-pause -> reconcilePages
      restart -> SaveQueue (empty draft) -> renewer (renewable-plan) -> BrowserLauncher
    page 'crash' -> patchright-browser-session -> page-crashed -> SessionCapture
      -> RecordingUpdate.hasCrashedPage -> RecordingUpdateView -> TUI notice

## Interfaces / Contracts

```ts
interface RenewedLaunchTarget { target: LaunchTarget; warnings: readonly string[] }
interface LaunchTargetRenewer { renew(): Promise<RenewedLaunchTarget>; release(): Promise<void> }
type SessionSignal = PageSignal | CertificateRequestSignal | PageCrashSignal;
RecordingUpdate     += { isPaused: boolean; hasCrashedPage: boolean }
LiveRecording       += { restart(): Promise<void>; pause(): void; resume(): Promise<void> }
StartRecordingDeps  += { renewer: LaunchTargetRenewer }
Timeline            += { pause: { pausedAtMs: number; recordedPages: PageStates } | null;
                         resumedAtMs: number | null }
// timeline-pause.ts: pauseTimeline, resumeTimeline, applyGatedSignal, elapsedMs
type CaptureChange = 'none' | 'requests' | 'notice' | 'timeline' | 'ended';
// requests -> save, notice -> publish, timeline -> save + publish, ended -> end()
class SessionCapture { apply(signal); answerDialog(answer, nowMs); pause(nowMs);
                       resume(nowMs); elapsedMs(nowMs) }  // each returns CaptureChange
class SaveQueue { schedule(take); cancel(); idle(); saveNow(recording) }
```

TUI changes:

- New intents: `toggle-pause` (`p`) and `request-restart` (`r`, mapped only while paused or after a failure).
- New actions: `request-restart`, `cancel-restart`, `recording-restarting`, `recording-restarted` and `recording-restart-failed{message}`.
- New `RecordingScreen` fields: `pausedAtMs`, `isConfirmingRestart`, `isRestarting`, `restartError` and `hasCrashedPage`.
- Keys by state: recording `p s x`; paused `p r s x`; confirm `y`/`n`; after a failure `r x` (`r` retries without a confirm); nothing while restarting. After a successful restart the recording runs unpaused.
- Render: the header shows `PAUSED` instead of `● REC`. Notice lines show the crash and the paused state. Banners cover restarting, the restart confirm and the wrapped restart error. Hints match each state.
- `AppServices` keeps its signature; only `LiveRecordingView` grows.

## File Changes

| File | Action | Description |
|---|---|---|
| `src/recording-capture/application/ports/launch-target-renewer.ts` | Create | Port (D1) |
| `src/recording-capture/application/session-capture.ts` | Create | Capture state and gated handling (D2, D9, D13, D14) |
| `src/recording-capture/application/save-queue.ts` | Create | Saves moved out of `RecordingRun` |
| `src/recording-capture/application/timeline-pause.ts` | Create | Gate, `t0` move, frozen elapsed, hover drop |
| `src/recording-capture/domain/reconcile-pages.ts` | Create | `PageStates`, `reconcilePages` |
| `src/recording-capture/application/recording-contracts.ts` | Create | `RecordingUpdate`, `LiveRecording`, `StartRecordingDeps`, request types and `DEFAULT_DISPLAY`, split out of `recording-session.ts`, which re-exports them (no circular import) |
| `src/recording-capture/application/recording-session.ts` | Modify | Facade: `restart`/`pause`/`resume`, `attach`, `launchSession` |
| `src/recording-capture/application/session-timeline.ts` | Modify | New fields; export `offsetFor`, `withEvents` |
| `src/recording-capture/application/ports/browser-launcher.ts` | Modify | `PageCrashSignal` |
| `src/recording-capture/adapters/patchright-browser-session.ts` | Modify | `watchCrash(page, life)` for every page, through the queue |
| `src/composition/renewable-plan.ts` | Create | Plan holder (D6) |
| `src/composition/recording-launch.ts` | Modify | Passes the renewer; `release` reads the current plan; restart hook wraps errors with `explainLaunchFailure` |
| `src/composition/recording-views.ts` | Modify | Maps the new fields; pass-throughs |
| `src/tui/domain/{app-views,intent,keymap,app-action,app-state,reduce-recording,app-reducer}.ts` | Modify | As listed above |
| `src/tui/application/recording-intents.ts` | Create | Recording handlers moved out (the controller is at 288 lines) |
| `src/tui/application/{recording-flow,screen-router,tui-controller}.ts` | Modify | `togglePause`, `requestRestart`, `answerRestart`; confirm routing |
| `src/tui/render/screens/recording-screen.ts` | Modify | Banner, notices, hints, frozen clock |
| `README.md` | Modify | Recording step 2 text and the `Recording` key row |

## Testing Strategy

All tests use fakes or headless browsers. Vitest sets `BROWSER_RECORDER_HEADLESS=1`.

| Layer | What | Rig |
|---|---|---|
| Domain | `reconcilePages`: each rule, opened-then-closed gives nothing, ordering | plain values |
| Application | gate, `t0` move (a 30 s pause adds no gap), frozen elapsed, stale hover, last page closed while paused, no `wait-for-url` after a paused click | `session-timeline` style + `tests/support/session-signals.ts` |
| Application | restart order, empty draft, resets, stale browser ignored, failure then retry, stop during a restart, crash flag, dialog answered while paused | new `tests/support/recording-run-rig.ts` (the `begin()` harness from `recording-session.test.ts`, already at 672 lines, plus `createFakeLauncher` and a fake renewer) in new `recording-restart.test.ts` and `recording-pause.test.ts` |
| Composition | renew/release counts; restart via `app-services-rig` (`createFakeProfiles`, `failNextPrepare`, `failNextLaunch`); a single trust and a single restore | new `renewable-plan.test.ts`, `recording-launch-restart.test.ts`; existing `recording-launch-server-trust.test.ts` stays green |
| TUI | keys, reducers, render, flow, controller | `keymap`, `app-reducer`, `recording-screen`, `recording-flow`, `tui-controller` tests; `FakeLiveRecording` gains `restart`/`pause`/`resume` and `restartError`; test literals move to builders in `tests/support/tui-fixtures.ts` |
| Adapter | `page-crashed` emitted from a fake page `crash` event (headless `chrome://crash` gave no event and CDP `Page.crash` hung) | `tests/unit/recording-capture/page-crash-watch.test.ts` |

## Threat Matrix

N/A: restart reuses the existing launcher without changing it. There is no new command, argument, environment variable, executable resolution or VCS automation.

## Migration / Rollout

No migration: `schemaVersion` stays 2 and there are no new event kinds. No version bump either: `package.json` is at 0.3.0, which is unreleased (the latest tag is `v0.2.0`). Commit groups: (1) extract `SaveQueue` and `SessionCapture` while the tests stay green, (2) crash, (3) pause, (4) restart in the application and composition, (5) TUI, (6) README and specs.

## Open Questions

None blocking. Renewed browser warnings replace warnings from the first plan after restart (the selected certificate caution is retained separately). After a failed restart, Ctrl+C still saves through `stop()`: the empty recording after a failure past the reset, or the retained events and their frozen duration when the old browser did not close; if the empty-snapshot save failed at `recording.json`, the prior successful disk draft remains until a later save or discard; if it failed at `script.mjs`, the empty `recording.json` sits beside the previous `script.mjs`.
