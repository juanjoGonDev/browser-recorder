# Apply progress: client-certificate-request-notice

Mode: Strict TDD. All tasks P0-P12 done (single PR #22, one commit per phase).

## Commits (branch `feat/certificate-vault`, not pushed)

| Phase | Commit |
|---|---|
| change docs | `docs: propose the client certificate request notice` |
| P0 | `refactor: add certificate request contracts` |
| P1-P2 | `feat: collect client certificate requests during recording` |
| P3 | `feat: detect client certificate requests in the browser context` |
| P4 | `feat: parse and suggest certificate requests in the library` |
| P5 | `feat: drop covered origins and track saved certificate requests` |
| P6 | `feat: add the library notice and request-aware prefill` |
| P7 | `fix: show a failed save when the recording ends` |
| P8 | `feat: show the certificate request notice after recording` |
| P9 | `test: cover certificate request notice against an mTLS server` |
| P10-P12 | `docs: describe the certificate request notice` |

## TDD evidence

| Task | RED (seen failing) | GREEN | Triangulation |
|---|---|---|---|
| 0.x | typecheck errors after the type split | typecheck + 2637 tests green | skipped: type-only |
| 1.1-1.2 | module missing | 16 tests | other host, near-miss error text, cap 64, covered origin takes no slot |
| 2.1-2.4 | 6 of 8 new tests failed (`certificateRequests` undefined) | 405 recording-capture tests | repeats, covered, 64 cap, debounce, browser closed |
| 3.2-3.3 | 4 of 5 timed out waiting for the signal | 5 tests | subresource, popup, plain server and refused port emit nothing |
| 4.1-4.3 | module missing; 3 parse tests failed | 172 library tests | non-array kinds, bad entries, cap, rename/browser/assign/unassign, scripts |
| 5.1 | 5 of 8 failed | 25 tests | cap before/after covering, no certificate, fewer than 32 |
| 5.2-5.3 | module missing; 3 view tests failed | green | failed save, later success |
| 5.4 | 2 failed (checked by stashing the source) | green | with and without assignment |
| 6.1-6.4 | module missing; reducer same-state failed; picker 2 failed | 559 tui tests | one/two/three origins, other screen, stale assignment |
| 7.1-7.2 | 2 failed: failure lost when the closing update arrives first | green | discard, user-closed browser |
| 8.1 | 3 of 11 failed | green | stop, closing update, failed save, none |
| 8.2 | characterization over the P6 change | green | requests first, assigned, Esc, Enter, stale |
| 8.3 | warning-lines 4 failed; library notice 2 failed | green | wrap widths, empty library, no notice |
| 9.x | integration and e2e over finished code | green | covered origins, failed save, control server |

Notes: 5.2 and 6.1 test and implementation were written in one step; RED was
confirmed afterwards by removing the module. 8.2 and 9.x were written after the
code they exercise, so they are regression coverage, not RED evidence.

## Binding resolutions applied

- R1: `parseRecording` adds `certificateRequests` only when non-empty. Tests: parse, rename, change browser and assign on a recording without requests write no key (byte-identical file).
- R2: every object-literal fixture updated (`certificateNotice`, `certificateRequests`) in the listed tui and integration test files; `tui-controller-timing` needed no change (it uses `toMatchObject`).
- R3: `RecordingRun` collects up to 64 distinct origins; the composition removes covered origins first, then caps at 32. This removes the under-32 edge of D4.
- R4: tests assert on the `SavedRecordingView` from the tracker, not on the `Recording` that `LiveRecording.stop()` returns.
- R5: private `LiveRecordingFlow.isStopping` renamed to `isEnding`; `RecordingScreen.isStopping` unchanged. A failed save on stop is now shown even with no requests.
- R6: `handleKey` calls `LibraryFlow.dismissNotice()` before the null-intent early return (logic kept out of `tui-controller.ts`, 288 lines).
- R7: the state field is `certificateNotice`; the action stays `library-notice`.
- R8: `summarize-recording` and the composition integration test show rows differing only by requests render identically.
- R9-R11: design, spec and proposal updated in this phase.

## Deviations and reconciliation

- Design says P0 on the main worktree; done on this worktree's branch as its own commit.
- Test layout: design named `tests/unit/tui/application/...` and `handle-key.test.ts`; the repo's tui tests are flat, so the new files are `recording-flow`, `tui-controller-notice`, `library-notice` and `warning-lines` under `tests/unit/tui/`.
- `session-rig.ts` needed no change; `patchright-browser-session.test.ts` was adjusted instead (narrowing on `kind`).
- D7: `stop()` resolves a `SavedRecordingView` from the tracker; the closing update carries it too. Spec text fixed accordingly.
- A notice is also rendered on an empty library, in case the list load failed.
- A first full run of `tests/unit/recording-capture` + `tests/integration/recording-capture` had one transient failure that did not reproduce in two reruns or in the full suite.
- SECURITY.md: read through, no statement is made false by the field (origins only), so no edit.

## Gate (P12)

- `pnpm quality` exit 0: 288 files passed, 2 skipped; 3202 tests passed, 7 skipped (baseline before the change: 273 files, 3062 tests).
- `pnpm test:coverage` exit 0: statements 98.14, branches 94.68, functions 98.11, lines 98.97.
- `pnpm build` exit 0. `package.json` version still 0.3.0; no tag or release created.
