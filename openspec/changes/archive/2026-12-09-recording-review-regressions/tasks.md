# Tasks: recording review regressions

1. [x] RED: Back after a waited `location.replace` and after an unrecorded same-index replacement records one `go-back`; a push at the next index still records two. Evidence: `session-timeline.test.ts` "a new entry ID at the same history index" failed with an extra `go-back`.
2. [x] GREEN: treat a same-index, non-traversal navigation as `replace` in `applyNavigation` and `recordImplicitEntry`. Evidence: `0174724`.
3. [x] RED: an action-opened `about:blank` popup waits for its first real URL. Evidence: the new `session-timeline.test.ts` case failed with no `wait-for-url`.
4. [x] GREEN: restore the `openedUrl === url` opening rule and drop the unused input. Evidence: `e0d9a7a`; every pause and popup test stays green.
5. [x] RED: flushing one session does not wait on another session's pending reader. Evidence: `patchright-browser-session.test.ts` failed while the registry was process-wide.
6. [x] GREEN: per-session reader set from `createParts` through the wiring deps; module globals and weak references removed. Evidence: `c5efea6`.
7. [x] REFACTOR: recording-screen row constants, one crash-notice helper and the clipped-frame assertion. Evidence: `7d25898`; a mutation of the budget fails four frame tests.
8. [x] REFACTOR: shared `isPassiveSignal`, `isUnrelatedToPausedTrigger` rename, required `flushPendingSignals`, ended timeline stored first. Evidence: `1a641c4`, `6b47de8`, `a99963b`.
9. [x] Align the restart requirement with "Restart respects profile mode" and run typecheck, strict lint, format check, deadcode, dependency check and the recording-capture, TUI and composition unit suites. Evidence: all green; the PR stays at or below 100 changed paths.
