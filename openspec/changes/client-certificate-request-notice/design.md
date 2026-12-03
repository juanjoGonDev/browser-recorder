# Design: Client certificate request notice

## Technical Approach

The recording-capture adapter turns client-certificate failures from the context-level `requestfailed` event into a `certificate-requested` signal. `RecordingRun` collects the origins outside the timeline and adds `certificateRequests` to its snapshots. The composition drops the origins that the saved assignment covers and remembers what the library stored. The TUI then shows those origins as a library notice. The library parses the field leniently and uses it to prefill `c`. `schemaVersion` stays 2.

## Architecture Decisions

| # | Decision | Choice | Rejected (why) |
|---|---|---|---|
| 1 | Signal (D5) | `SessionSignal = PageSignal \| CertificateRequestSignal`. `applySignal` takes `PageSignal`, and `RecordingRun.handle` consumes the new kind first | A fake `pageId` (it would leak into the timeline) |
| 2 | Detection | `watchCertificateRequests` registers `context.on('requestfailed')` in `startPatchrightSession` before the start-page `goto` and emits directly. The hub holds signals that arrive before anyone subscribes | Per-page listeners (they miss workers) |
| 3 | Collection | Distinct origins in first-seen order, skipping the handoff origins, at most 64 (twice `MAX_CERTIFICATE_ORIGINS`; binding resolution R3). A new origin schedules the debounced save, so an interrupted run keeps it | Filtering only at save (covered origins would take cap slots) |
| 4 | Coverage (D2, D3) | `withCertificateAssignment` removes the origins in the merged assignment, omits an empty key and never extends the assignment. It removes covered origins first and then caps at 32, so survivors fill the cap. Because the run keeps 64 and an assignment holds at most 32 origins, a full list never ends up under 32 (R3 removes the under-32 edge this row used to accept) | Doing it in `RecordingRun` (derivation lives in script-library) |
| 5 | Parse (D6) | Keep the strings that `normalizeOrigin` accepts, then apply `mergeOrigins(list, [])`. A non-array gives none. `parseRecording` adds the key only when the cleaned list is not empty, like the assignment reader (R1). Library rewrites already carry the field, so `library-service.ts` is unchanged | A strict parse |
| 6 | Prefill (D1) | Pure `suggestCertificateOrigins`: with no assignment, `mergeOrigins(requests, derived)`; otherwise `mergeOrigins(stored, requests)`. The TUI always calls `suggestedOrigins`, and `preselectPicker` always uses its result | Merging in the TUI |
| 7 | Outcome (D7) | `trackSavedCertificateRequests` wraps the innermost sink and keeps the field from the last save attempt (`[]` when that attempt failed). `LiveRecordingView.stop()` resolves `SavedRecordingView`, and the closing `RecordingUpdateView` carries `certificateRequests` | `RecordingSink.save` returning data (every fake would change); a getter on the view (temporal coupling) |
| 8 | Ending race | The private `LiveRecordingFlow.isEnding` in `recording-flow.ts` (renamed from `isStopping`; discard now sets it too; `RecordingScreen.isStopping` in `app-state.ts` is unchanged, R5) ignores the closing update while the flow's own call is still running. Today that update leaves the recording screen first, so a failed save on stop is never shown | — |
| 9 | Notice | `LibraryScreen.certificateNotice` (not `notice`, which `AssignCertificateMode` already uses, R7) and the action `library-notice` (`null` clears it), shown as a wrapped `!` warning under the status line. `handleKey` calls `LibraryFlow.dismissNotice()` before the null-intent early return, so any key, even one that maps to nothing, closes the notice and still does its normal job (Esc still leaves; R6). The clear is dispatched only while a notice shows. The text comes from the pure `certificateRequestNotice` | `library-error` (a red ✖ for something that is not an error); a modal notice (it would swallow the first Esc) |

Notice text: "`<a>`, `<b>` and `<c>` asked for a client certificate. Import one under Certificates, then assign it with c in the Library."

## Data Flow

    requestfailed -> certificateRequestOrigin -> {certificate-requested, origin}
      -> RecordingRun.addCertificateRequest -> scheduleSave / snapshot
      -> withCertificateAssignment (drop covered) -> tracker -> library.save
    stop():          SavedRecordingView <- tracker
    browser closed:  closing update.certificateRequests <- tracker
      -> RecordingFlow.leave -> showLibrary -> library-notice
    next key -> library-notice null
    c -> suggestedOrigins -> suggestCertificateOrigins

## Interfaces / Contracts

```ts
// recording-capture/application/ports/browser-launcher.ts
export type PageSignal = { readonly receivedAt: number; readonly pageId: PageId } & (/* today's variants */);
export interface CertificateRequestSignal { readonly kind: 'certificate-requested'; readonly origin: string }
export type SessionSignal = PageSignal | CertificateRequestSignal;
// recording-capture/domain/certificate-requests.ts
export function certificateRequestOrigin(url: string, errorText: string): string | null;
export function addCertificateRequest(requests: readonly string[], origin: string, covered: readonly string[]): readonly string[];
// shared/domain/recording.ts (after certificate, before events)
readonly certificateRequests?: readonly string[];
// script-library/domain
export function parseCertificateRequests(raw: unknown): readonly string[];
export function suggestCertificateOrigins(recording: Recording): readonly string[];
// composition
export interface SavedCertificateRequests { readonly sink: RecordingSink; current(): readonly string[] }
RecordingViewHooks.savedCertificateRequests: () => readonly string[];
// tui/domain
export interface SavedRecordingView { readonly certificateRequests: readonly string[] }
RecordingUpdateView.certificateRequests: readonly string[]; // non-empty only on the closing update
LiveRecordingView.stop(): Promise<SavedRecordingView>;
LibraryScreen.certificateNotice: string | null;
AppAction |= { type: 'library-notice'; message: string | null };
export function certificateRequestNotice(origins: readonly string[]): string | null;
```

## File Changes

| Layer | Create | Modify |
|---|---|---|
| shared | — | `src/shared/domain/recording.ts` |
| recording-capture | `domain/certificate-requests.ts` | `application/ports/browser-launcher.ts`, `application/session-timeline.ts`, `application/recording-session.ts`, `adapters/patchright-browser-session.ts` |
| script-library | `domain/parse-certificate-requests.ts`, `domain/suggest-certificate-origins.ts` | `domain/parse-recording.ts` |
| composition | `saved-certificate-requests.ts` | `recording-certificate.ts`, `recording-launch.ts`, `recording-views.ts`, `certificate-app-services.ts` |
| tui | `domain/certificate-request-notice.ts` | `domain/{app-views,app-state,app-action,app-reducer,reduce-library,certificate-picker}.ts`, `application/{recording-flow,certificate-assign-flow,tui-controller,ports/app-services}.ts`, `render/warning-lines.ts`, `render/screens/library-screen.ts` |
| tests | `tests/support/mtls-server.ts` (moved out of the mTLS e2e) | `tests/support/{session-signals,session-rig,fake-app-services,persistent-context}.ts`, `tests/unit/recording-capture/{signal-hub,session-timeline}.test.ts` (`PageSignal` typing), `tests/unit/shared/contract-types.test.ts` |
| docs | — | `README.md` |

The contract types (shared, ports, `app-views`, `app-state` and `app-action`) land first, in a commit of their own.

## Testing Strategy

| Layer | What | Approach |
|---|---|---|
| Unit | The classifier and `addCertificateRequest` (spec tables, cap, handoff skip). `RecordingRun`: no event is added, offsets are unchanged, the debounced save keeps the field, and there is no key without requests. The lenient parse; rewrites keep the field; scripts are unchanged; the suggestion caps; the tracker clears on failure; covered origins are removed; the notice text; the reducer returns the same state on a no-op; the notice wraps at 80 columns. Flow: stop, close, failure (error only), discard (no notice), any key dismisses, Esc leaves | Pure tables, a fake launcher and fake services |
| Integration | Headless Chromium against the mTLS server and a control server: the start URL, a subresource and a popup each emit the origin, and the control server emits none. Composition with the fake launcher: the stop result, the closing update and the file. The TUI session frame shows the notice, then clears it | `launchPersistent({ shouldIgnoreHttpsErrors: true })`, as in the spike |
| E2E | Composed services record headlessly against the mTLS server: stop returns `[origin]` and the file holds it. A recording against the control server has no key | A test launcher, as in the round-trip e2e |

## Dependency-Cruiser Impact

None. Every new import uses a direction the rules already allow: a feature's domain, application and adapters import its own domain and `shared/domain`; the composition imports the script-library domain; tui render imports tui render. No rule is edited.

## Threat Matrix

N/A — no routing, shell, subprocess, VCS/PR automation, executable-file classification, or process-integration boundary.

## Migration / Rollout

No migration: the field is optional. Older versions ignore it and drop it when they rewrite a recording. No version bump: this branch already raises `package.json` to 0.3.0, so the change ships inside that release (R9).

## Open Questions

- [ ] Service-worker failures are assumed to reach the context-level event; no test covers them.
- [ ] Headed mode and Brave may show an OS certificate picker instead of failing (best effort).
- [x] The spec said entries that are "not already an origin" are dropped, but one of its scenarios normalizes `HTTPS://A.test:443/x`. The design follows D6 and that scenario: any https URL is normalized; the spec wording was fixed (R10).
