# Tasks: Client certificate request notice

Single PR (commits land on the existing PR #22), one commit group per phase, no
review budget. Every behavior task is RED (a named failing test, seen failing
for the right reason) -> GREEN (minimum code, then a second case to
triangulate) -> REFACTOR (tests green). Type-only contract tasks are verified by
`pnpm typecheck`. Tests never open browser windows
(`BROWSER_RECORDER_HEADLESS=1`), never touch real profiles or the real
keystore, and write nothing under `recordings/`. Limits: 40 lines per function,
300 per source file (800 per test), 3 parameters, complexity 10, depth 3. Do not
weaken `.dependency-cruiser.json`. Tests live in
`tests/unit|integration|e2e/<feature>/`; every test is in a top-level
`describe` named after the module, uses `it`, and asserts real behavior.
No version bump (0.3.0 is already in PR #22). Commits are Conventional Commits
in English, no AI attribution, never `--no-verify`.

Marker `[P]` = may run in a parallel worktree after Phase 0 is merged. Unmarked
tasks are sequential. Where the design and a spec disagree, the design wins;
record it in apply-progress and fix the docs in Phase 12.

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | 2,200 - 3,000 (about 60% tests and support code) |
| 400-line budget risk | High, but not applicable: AGENTS.md sets no review budget |
| Chained PRs recommended | No (single-pr, no budget; work packages are commit groups) |
| Suggested split | None. One commit group per phase inside PR #22 |
| Delivery strategy | single-pr |
| Chain strategy | size-exception (not needed: AGENTS.md "No review budget") |

Decision needed before apply: No
Chained PRs recommended: No
Chain strategy: size-exception
400-line budget risk: High

### Suggested Work Units (commit groups inside PR #22)

| Unit | Goal | Commit | Focused test command | Rollback boundary |
|------|------|--------|----------------------|-------------------|
| P0 | Contracts | `refactor: add certificate request contracts` | `pnpm typecheck && pnpm vitest run tests/unit/shared` | types only |
| P1-P2 | Detection domain, `RecordingRun` collection | `feat: collect client certificate requests during recording` | `pnpm vitest run tests/unit/recording-capture` | `src/recording-capture` |
| P3 | Patchright detection | `feat: detect client certificate requests in the browser context` | `pnpm vitest run tests/integration/recording-capture` | adapter |
| P4 | Library parse and suggestion `[P]` | `feat: parse and suggest certificate requests in the library` | `pnpm vitest run tests/unit/script-library` | `src/script-library` |
| P5 | Composition coverage and tracker | `feat: drop covered origins and track saved certificate requests` | `pnpm vitest run tests/unit/composition` | `src/composition` |
| P6 | TUI domain `[P]` | `feat: add the library notice and request-aware prefill` | `pnpm vitest run tests/unit/tui/domain` | `src/tui/domain` |
| P7 | Lost save error fix | `fix: show a failed save when the recording ends` | `pnpm vitest run tests/unit/tui/application/recording-flow.test.ts` | `recording-flow.ts` |
| P8 | TUI flows and render | `feat: show the certificate request notice after recording` | `pnpm vitest run tests/unit/tui` | `src/tui` |
| P9 | Integration and e2e | `test: cover certificate request notice against an mTLS server` | `pnpm vitest run tests/integration tests/e2e` | tests |
| P10-P12 | Docs, reconcile, gate | `docs: describe the certificate request notice` | `pnpm quality && pnpm test:coverage && pnpm build` | docs |

## Phase 0: contracts (own commit, main worktree; types only)

- [x] 0.1 `src/shared/domain/recording.ts`: add `readonly certificateRequests?: readonly string[]` after `certificate`, before `events`. Test `tests/unit/shared/contract-types.test.ts`: a `Recording` with and without the field compiles and keeps `schemaVersion` 2. Spec: script-library "Certificate requests in the recording schema".
- [x] 0.2 `src/recording-capture/application/ports/browser-launcher.ts`: split into `PageSignal` (today's variants), `CertificateRequestSignal` (`kind: 'certificate-requested'`, `origin`) and `SessionSignal = PageSignal | CertificateRequestSignal`. Change `applySignal` in `application/session-timeline.ts` to take `PageSignal`; update `tests/unit/recording-capture/{signal-hub,session-timeline}.test.ts` and `tests/support/{session-signals,session-rig}.ts` typing only. Spec: recording-capture detection.
- [x] 0.3 TUI view types: `SavedRecordingView { certificateRequests }`; `RecordingUpdateView.certificateRequests` (non-empty only on the closing update); `LiveRecordingView.stop(): Promise<SavedRecordingView>` in `src/tui/domain/app-views.ts` and `app-services.ts`; `LibraryScreen.notice: string | null` in `app-state.ts`; action `{ type: 'library-notice'; message: string | null }` in `app-action.ts` (reducer case stubbed to return state unchanged). Fix compile in `tests/support/fake-app-services.ts` and `tests/support/persistent-context.ts`. Spec: tui "Certificate request notice after recording".
- [x] 0.4 `pnpm typecheck` green; `pnpm test` still green (no behavior change). Commit.

## Phase 1: detection domain, pure `[P]`

- [x] 1.1 RED `tests/unit/recording-capture/certificate-requests.test.ts` "certificateRequestOrigin": table of the spec scenarios (needed error, bad cert error with `HTTPS://Secure.test:443/x?y=1#z`, port `8443` kept, `ERR_CONNECTION_REFUSED` and `ERR_CERT_AUTHORITY_INVALID` ignored, `http://` ignored, `not a url` ignored without throwing). GREEN `src/recording-capture/domain/certificate-requests.ts` on `normalizeOrigin` and an exact-match error set. Triangulate: a different host and an error text that merely contains the code (`xnet::ERR_BAD_SSL_CLIENT_AUTH_CERT`) yields null.
- [x] 1.2 RED "addCertificateRequest": appends in first-seen order, ignores repeats, skips `covered` (handoff) origins, stops at 32 (40 distinct origins keep the first 32), returns the same array reference on a no-op. GREEN. Triangulate with a covered origin that must not take a cap slot.

## Phase 2: `RecordingRun` collection (spec: recording-capture "collected and saved")

- [x] 2.1 RED `tests/unit/recording-capture/recording-session.test.ts` "certificate-requested signal adds no event": three events plus one signal leave `events` at three with unchanged offsets. GREEN: `RecordingRun.handle` consumes `certificate-requested` before `applySignal`.
- [x] 2.2 RED "snapshot carries certificateRequests": one origin gives `["https://secure.test"]`; repeated and mixed origins keep first-seen order (`secure`, `other`); no key at all (`'certificateRequests' in snapshot` false) when none were seen. GREEN: `addCertificateRequest` plus conditional spread in `snapshot()`. Triangulate: byte-identical JSON to a run without the feature.
- [x] 2.3 RED "handoff origins skipped": an origin covered by the launch handoff is not collected. GREEN: pass the handoff origins as `covered`.
- [x] 2.4 RED "new origin schedules the debounced save": with fake timers, a signal alone triggers the debounced save and the saved snapshot holds the origin (spec "Saved on interruption"). A repeated origin schedules no extra save. GREEN.
- [x] 2.5 REFACTOR: keep `recording-session.ts` under 300 lines and every function under 40 (extract helpers if needed). `pnpm deps:check`.

## Phase 3: Patchright adapter (spec: detection, popup and subresource)

- [x] 3.1 RED `tests/unit/recording-capture/signal-hub.test.ts` "holds signals until subscribed": a `certificate-requested` signal emitted before any subscriber is delivered on subscribe. GREEN in the hub if not already covered.
- [x] 3.2 RED `tests/integration/recording-capture/certificate-request-detection.test.ts` (headless Chromium, `launchPersistent({ shouldIgnoreHttpsErrors: true })`) against `tests/support/mtls-server.ts`: start URL, a subresource and a popup each emit `{ kind: 'certificate-requested', origin }`; a control https server without client auth emits none. First move the mTLS server helper out of the mTLS e2e into `tests/support/mtls-server.ts` (refactor, e2e stays green). GREEN: `watchCertificateRequests` in `adapters/patchright-browser-session.ts` registers `context.on('requestfailed')` in `startPatchrightSession` before the start-page `goto`, classifies with `certificateRequestOrigin(request.url(), failure.errorText)` and emits directly.
- [x] 3.3 Triangulate: a request failing with another error (refused port) emits nothing. Keep the adapter under 300 lines (split a file if needed). Skipped unless headless Chromium is available, never headed.

## Phase 4: script-library parse and suggestion `[P]` (spec: script-library)

- [x] 4.1 RED `tests/unit/script-library/parse-certificate-requests.test.ts` "parseCertificateRequests": non-array (string, number, object) gives `[]`; `["https://a.test", 7, "http://b.test", "not a url", "", "https://c.test"]` gives `a`, `c`; `["HTTPS://A.test:443/x", "https://a.test", "https://b.test"]` gives `a`, `b`; 40 distinct keep 32; `[]` and all-invalid give `[]`. GREEN `domain/parse-certificate-requests.ts`: keep strings `normalizeOrigin` accepts, then `mergeOrigins(list, [])` (design D6).
- [x] 4.2 RED `tests/unit/script-library/parse-recording.test.ts`: a recording with the field round-trips (`https://a.test`, `https://b.test:8443`); a legacy file reports none and is valid; an invalid field never invalidates the recording; an empty cleaned list leaves the key absent on the parsed `Recording`. GREEN: `parse-recording.ts` uses the parser. Triangulate: rename, change-browser, assign and unassign keep the field (extend `library-service` tests; `library-service.ts` stays unchanged), and two recordings with identical events produce byte-identical scripts with and without requests.
- [x] 4.3 RED `tests/unit/script-library/suggest-certificate-origins.test.ts` "suggestCertificateOrigins": the six spec scenarios (requests first without assignment, no requests, assignment present ignores derived, assignment without requests, 30+5 cap, 31+3 cap). GREEN `domain/suggest-certificate-origins.ts` with `mergeOrigins(requests, derived)` or `mergeOrigins(stored, requests)`.

## Phase 5: composition (spec: "collected and saved", "Covered origin removed")

- [x] 5.1 RED `tests/unit/composition/recording-certificate.test.ts` "withCertificateAssignment drops covered origins": session certificate `c1` for `https://a.test`, navigation to `https://b.test`, requests `a`, `b`, `c` gives assignment `a`, `b` and requests `["https://c.test"]`; all covered omits the key; the assignment is never extended by requests; with no certificate nothing is removed. GREEN in `recording-certificate.ts`. Triangulate: more than 32 uncovered origins may leave fewer than 32 (accepted edge, design D4).
- [x] 5.2 RED `tests/unit/composition/saved-certificate-requests.test.ts` "trackSavedCertificateRequests": `current()` returns the field of the last save attempt; returns `[]` when that attempt failed (after an earlier success); returns `[]` before any save; the wrapped sink still receives the exact recording and rethrows failures. GREEN `src/composition/saved-certificate-requests.ts`, wrapping the innermost sink.
- [x] 5.3 RED `tests/unit/composition/recording-views.test.ts`: with the fake launcher, `LiveRecordingView.stop()` resolves `{ certificateRequests: [origin] }` (and `[]` without requests or on a failed save); the closing `RecordingUpdateView` carries `certificateRequests` and earlier updates carry none. GREEN in `recording-launch.ts`, `recording-views.ts` and `certificate-app-services.ts` through `RecordingViewHooks.savedCertificateRequests`. Triangulate with a save that fails on stop: error shown path, empty list.
- [x] 5.4 RED `tests/unit/composition/certificate-app-services.test.ts`: `library.suggestedOrigins` uses `suggestCertificateOrigins` (requests first without assignment; stored then requests with assignment). GREEN.

## Phase 6: TUI domain, pure `[P]` (spec: tui)

- [x] 6.1 RED `tests/unit/tui/certificate-request-notice.test.ts` "certificateRequestNotice": `[]` gives `null`; one origin gives the text `<a> asked for a client certificate. Import one under Certificates, then assign it with c in the Library.`; two and three origins join as `<a>, <b> and <c>`; order preserved. GREEN `src/tui/domain/certificate-request-notice.ts`.
- [x] 6.2 RED `tests/unit/tui/app-reducer.test.ts`: `library-notice` sets and clears `LibraryScreen.notice`; on a non-library screen or an unchanged value the same state reference is returned. GREEN in `app-reducer.ts` and `reduce-library.ts`.
- [x] 6.3 RED `tests/unit/tui/handle-key.test.ts`: while a notice is set, any key dispatches `library-notice null` first and still performs its normal intent (`c` opens the picker, Esc leaves the library). GREEN in the key handling of `tui-controller.ts`/`reduce-library.ts`. Triangulate: with no notice no extra action is dispatched.
- [x] 6.4 RED `tests/unit/tui/certificate-picker.test.ts`: `preselectPicker` always uses the result of `suggestedOrigins` (requests-first order shown in the field; stale assignment still preselects "No certificate"). GREEN in `certificate-picker.ts`; `suggestedOrigins` is always called (design D6).

## Phase 7: lost save error fix, own commit (spec: tui "Save failure"; design D8)

- [x] 7.1 RED `tests/unit/tui/application/recording-flow.test.ts` "failed save on stop is shown": stop with a sink whose save rejects; the closing update arrives while the flow's own `stop()` call is still running; expect the error screen/message, not a silent return to the library. Seen failing for the right reason (today the closing update leaves the recording screen first and the error is lost). GREEN: rename `isStopping` to `isEnding`, make discard set it too, and ignore the closing update while `isEnding` is true.
- [x] 7.2 Triangulate: discard with a closing update shows no error and no notice; a browser closed by the user (no flow call) still leaves normally. REFACTOR with tests green; commit `fix: show a failed save when the recording ends`.

## Phase 8: TUI flows and render (spec: tui)

- [x] 8.1 RED `tests/unit/tui/application/recording-flow.test.ts` notice outcomes: stop with `["https://secure.test"]` leaves to the library and dispatches `library-notice` with the text; closing update with requests (browser closed by user) does the same; no requests dispatches nothing extra and the post-save flow equals today; failed save shows the error only and no notice; discard shows no notice; covered origins only (empty list) shows none. GREEN in `recording-flow.ts` using `certificateRequestNotice`.
- [x] 8.2 RED `tests/unit/tui/application/certificate-assign-flow.test.ts`: `c` prefills from `suggestedOrigins`; Esc leaves the recording unchanged; Enter with untouched prefill saves the requested origins; a stale assignment still preselects "No certificate". GREEN in `certificate-assign-flow.ts`, `tui-controller.ts` and `ports/app-services.ts`.
- [x] 8.3 RED `tests/unit/tui/render/library-screen.test.ts` and `warning-lines.test.ts`: the notice renders as a wrapped `!` warning under the status line, wrapped at 80 columns with no line over 80; without a notice the frame equals today's golden; two library rows differing only by requests render identically (spec "Requests show no marker"). Assert text and row content, never CSS classes. GREEN in `render/warning-lines.ts` and `render/screens/library-screen.ts`.
- [x] 8.4 REFACTOR: all TUI files within size and function limits; `pnpm deps:check`.

## Phase 9: integration and e2e (headless only)

- [ ] 9.1 `tests/integration/composition/certificate-requests.test.ts` with the fake launcher: stop result, closing update and file content agree on the persisted origins; covered origins are absent; a failed save leaves the file untouched and the result empty.
- [ ] 9.2 `tests/integration/tui/certificate-request-notice.test.ts`: the TUI session frame shows the notice after stop, then the next key clears it and runs its normal job.
- [ ] 9.3 `tests/e2e/certificate-requests/mtls-notice.test.ts`: composed services record headlessly against the mTLS server through a test launcher (as in the round-trip e2e): `stop()` returns `[origin]` and `recording.json` holds it; against the control server the file has no key and its bytes match a pre-feature recording. Skipped unless headless Chromium is available; `recordings/` untouched (temp dir).

## Phase 10: docs

- [ ] 10.1 `README.md`: add a section on the client certificate request notice: what is detected (failed requests across the whole recording context, popups and subresources included), the notice after saving, the saved `certificateRequests` field (origins only, omitted when empty), the `c` prefill order, and the limits: only required client authentication is detected; optional authentication stays silent; headed mode and Brave may show an OS picker instead of failing (best effort); service-worker failures are assumed but untested; covered origins are not listed.
- [ ] 10.2 `SECURITY.md`: no change, because the design's threat matrix is N/A and the field holds only origins, never labels, credentials or key material. Confirm with a read-through and note it in apply-progress. Edit only if that read-through finds a statement the field makes false.

## Phase 11: reconciliation (docs commit)

- [ ] 11.1 Fix the script-library spec wording (`specs/script-library/spec.md`, requirement "Certificate requests in the recording schema"): replace "not valid https URLs or not already an origin MUST be dropped; valid entries MUST be normalized" with wording that matches design D6 and the scenario normalizing `HTTPS://A.test:443/x`: any string that is a valid https URL is normalized to its origin (path, query and fragment stripped); other entries are dropped. Align the matching "Entries normalized and deduplicated" scenario if needed.
- [ ] 11.2 Re-read the three delta specs against the final code and record every other spec/design difference (for example the D4 under-32 edge, the D7 `SavedRecordingView` shape, `isStopping` renamed to `isEnding`) in the apply-progress notes with the decision taken. Where the design names win, fix the spec text in the same commit.

## Phase 12: quality gate

- [ ] 12.1 `pnpm format`, then `pnpm quality` (`typecheck`, `lint:strict`, `format:check`, `deadcode`, `deps:check`, `test`) green. Fix findings; do not weaken lint or dependency rules.
- [ ] 12.2 `pnpm test:coverage` green with the repo's thresholds.
- [ ] 12.3 `pnpm build` green. Confirm `package.json` `version` is still `0.3.0` and no tag or release was created.
