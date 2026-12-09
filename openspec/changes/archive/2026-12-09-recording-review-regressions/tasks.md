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

## Review round 1

10. [x] RED/GREEN: a resume on a running capture returns at once, so a pause requested right after it stays active. Evidence: `recording-pause.test.ts` "keeps a pause requested right after a resume without a pause"; `ad7eaa4`.
11. [x] RED/GREEN: a stop or discard during a restart's empty save or renewal renews and launches nothing; a launch already under way is still settled and closed. Evidence: `recording-restart.test.ts` concurrency cases; `30d865e`.
12. [x] RED/GREEN: a same-URL push that a paused click explains adds no replay position; pushes a recorded action explains still add one. Evidence: `session-timeline.test.ts` failed with three `go-back`s; `b458702`.
13. [x] RED/GREEN: a quiet push of unknown entry ID keeps a replay position with no live mapping; only a replace or two known, equal IDs reuse the current position. Evidence: `session-timeline.test.ts` failed with two `go-back`s; `3cb621d`.
14. [x] RED/GREEN: a popup a paused action opened, bound on resume without a goto, seeds its replay history, so a later Back is a `go-back`. Evidence: `timeline-pause.test.ts` failed with a `goto`; `0f07ec9`.
15. [x] RED/GREEN: a stale hover delivered after the next pause began is dropped; fresh hovers and clicks are kept. Evidence: `timeline-pause.test.ts` "stale hovers"; `41d1d1a`.
16. [x] RED/GREEN: a transient action popup opens in the first reconcile pass and closes in the closing pass; transient user tabs emit nothing. Evidence: `reconcile-pages.test.ts` ordering case; `aec05f4`.
17. [x] Test hygiene: the session capture script lives in the test scratch folder, and the timeline fixtures no longer derive entry IDs from indexes (`knownEntry` marks identity). Evidence: `c0e1fe1`, `f75f691`.
18. [x] Late navigation reports after the 1 s resume drain deadline stay out of scope, as recorded in the proposal.
19. [x] Run typecheck, strict lint, format check, deadcode, dependency check and the recording-capture, TUI and composition unit suites. Evidence: all green; the PR stays at or below 100 changed paths.

## Review round 2

20. [x] RED/GREEN: a quiet reload never adds a replay position, whatever its IDs. Evidence: `session-timeline.test.ts` failed with three `go-back`s; `179ebb1`.
21. [x] RED/GREEN: a same-index navigation reads as a replace only below Chromium's 50-entry cap (`MAX_HISTORY_ENTRIES`); at index 49 it stays a push. Evidence: `session-timeline.test.ts` "history cap" cases at 48 and 49; `dd895f6`.
22. [x] RED/GREEN: a late event's age leaves out a pause it spans (scroll at 1000, receipt 1150, age 150, pause 1050-1100 lands at 1000); zero-age signals keep the receipt-time origin. Evidence: `session-timeline.test.ts` failed with 950; `3741ddc`.
23. [x] RED/GREEN: text edits land while a resume drains; every other key stays ignored while busy. Evidence: `recording-flow-restart.test.ts` failed with an empty prompt; `122d3f8`.
24. [x] Test: a held `close()` shows renewal and launch wait for it; removing the await fails it. Evidence: `9349c9c`; `c797209` keeps `timeline-pause.test.ts` under the size cap.
25. [x] Docs: the pause prohibition covers signals received while paused, the resumed-dialog scenario names a recorded pre-pause opener, and the draft contract states what a failed `script.mjs` write leaves. Evidence: `ac27df4`.
26. [x] RED/GREEN: a late pre-pause signal other than a navigation keeps the baseline URL, so a paused Back still gets its catch-up `goto`; a pre-pause navigation still records its own URL. Evidence: `timeline-pause.test.ts` failed with no catch-up `goto`; `fb51fed`.
27. [x] Declined: a later recorded action on the page owns a delayed navigation over a pending paused trigger. That rule is deliberate and tested ("waits for a delayed navigation after a recorded post-resume action"), and telling an unrelated click apart needs action-to-navigation attribution.
28. [x] Declined: an older delayed navigation consuming a newer paused trigger across two pauses; rare, and it needs per-trigger identity.
29. [x] Run typecheck, strict lint, format check, deadcode, dependency check and the recording-capture, TUI and composition unit suites. Evidence: all green; the PR stays at or below 100 changed paths.
