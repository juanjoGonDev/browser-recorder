# Tasks: recording review follow-ups

1. [x] Add failing regressions for waited replacements, paused forward-branch reuse with unchanged final URL, aligned traversal after a non-navigating paused action, delayed navigation after another action, and action-opened page history.
2. [x] Fix replay-history bookkeeping for replacements, paused branch changes, and action-opened pages; preserve native traversal when histories align.
3. [x] Add and pass failing-first tests for renewed warning propagation and stale dialog responses across restart.
4. [x] Update the renewal port, recording update/view flow, and dialog response guard; keep existing browser-choice and restart contracts.
5. [x] Add failing TUI regressions for state-specific crash guidance and a four-warning restart failure at 40x10; update canonical TUI spec.
6. [x] Fix crash text and frame sizing without changing banner priority or loosening view constraints.
7. [x] Strengthen the renewal rig target and dialog identity assertions; split the long rig helper to meet the 40-line limit.
8. [x] Reconcile canonical capture/TUI specs and record CI evidence in apply-progress.
9. [x] Run focused tests, `pnpm quality`, `pnpm test:coverage`, and `pnpm build`; archive this change after every check passes.
10. [x] Add failing regressions for stable history-entry IDs, same-URL goto, implicit same-URL History API entries, paused dialog answers/repeated triggers, dialog-preserving resume, certificate-caution renewal, and restart-progress warning compaction.
11. [x] Replace replay identity mappings with CDP entry IDs and URLs; count implicit new entries, preserve replacements, and fall back to destination navigation when entry identity is unknown.
12. [x] Preserve paused navigation triggers across answered dialogs and repeated paused actions; keep resume available with pending dialogs; preserve certificate caution and restart progress visibility.
13. [x] Investigate the macOS scroll burst failure; rerun the same head and keep the existing quiet window and one-scroll assertion when it passes.
14. [x] Run focused tests plus `pnpm quality`, `pnpm test:coverage`, and `pnpm build`; record CI evidence, restore the archived OpenSpec path, and verify no more than 100 changed paths.
15. [x] Add failing behavior regressions for pending triggers through unrelated traversal/actions and page-initiated reload, unique ID rebinding, recorded-action popup cause, receipt-time pause gating, four-warning restart confirmation, and seeded no-change resume.
16. [x] Fix pending-trigger lifetime and replay-ID rebinding; keep page-initiated same-URL reloads replayable without changing browser-started reload behavior.
17. [x] Preserve popup opening cause across pause reconciliation and suppress queued actions according to receipt-time pause state while retaining their navigation context.
18. [x] Pin failed empty-snapshot save behavior and reconcile specs: live state resets, renewal waits for save, and a failed `recording.json` write keeps the last successful disk draft (a failed `script.mjs` write leaves the empty `recording.json` beside the previous `script.mjs`).
19. [x] Reserve restart-confirmation space only when needed; seed the no-change resume test with a prior event.
20. [x] Run focused tests plus full quality, coverage and build; record CI/review evidence, restore the archived OpenSpec path, and verify the PR remains at or below 100 changed paths.
21. [x] Add failing regressions for ambiguous navigation-history reads, receipt-time gating of native dialog answers and pre-pause queued signals, delayed-event offsets after a completed pause, and pending-trigger preservation across unrelated reload/same-URL history changes.
22. [x] Fix navigation identity and pause attribution so ambiguous history is unknown, delayed signals use receipt-time pause/origin state, and only a causal navigation consumes a paused trigger.
23. [x] Add failing popup/history regressions for action-opened POST results, opener-specific popup cause, and preserving actual URLs in replay history; clarify managed-profile restart behavior.
24. [x] Fix popup reconciliation and replay-history URL bookkeeping without changing the recording schema or destroying managed profile data.
25. [x] Add failing keymap/frame regressions for restart with pending dialogs and crash-notice visibility beside dialogs and warnings; correct certificate/dialog test timing fixtures.
26. [x] Fix paused-dialog recovery controls and reserve enough bounded rows for compact crash guidance; make the symlink test independent of a UNC checkout path.
27. [x] Update README and canonical specs, run focused suites and full quality/coverage/build, investigate cross-platform CI failures, and verify the PR remains at or below 100 changed paths before push/review.
28. [x] Add failing behavior tests for delayed navigation reports crossing resume, unrelated paused page changes during pre-pause delivery, transient action-opened popups, dialog causality, pending-dialog pause controls, dialog-specific crash guidance, and restart-failure row allocation.
29. [x] Drain pending navigation reporters and queued signals before recording resumes; test that delayed pause-time navigation reconciles once to the final URL, including a reporter registered during the drain.
30. [x] Preserve independent page state while updating one delayed pre-pause signal; emit bind-and-close for transient action-opened popups but continue omitting transient user tabs.
31. [x] Record post-resume dialog answers only when their triggering action was recorded; align D13, canonical specs, README and PR summary with the tested contract.
32. [x] Keep pause available with running dialogs, render accurate crash recovery keys, and let a fitting restart failure take the empty timeline placeholder's row.
33. [x] Scope unknown-history-ID fallback to traversal in the canonical and archived capture specifications; preserve browser-started reload as `reload`.
34. [x] Investigate the Windows busy-click CI failure and rerun the same test locally; keep its timing threshold unchanged. Fresh CI is tracked in task 41.
35. [x] Run focused suites plus full quality, coverage and build; verify no more than 100 changed paths before push and review.
36. [x] Run read-only worktree audits of capture/navigation, dialog/TUI, and specs; remove the worktrees and branches after review.
37. [x] Reproduce restart-failure clipping and excess warning compaction; budget warnings against the minimum rows needed to show the full failure.
38. [x] Reproduce a popup reader and a new report during resume's drain; repeat queue/reader passes until queued signals, reader registration, and report starts stabilize.
39. [x] Bound navigation history reads by a total deadline; report unknown entry identity when CDP never settles.
40. [x] Align canonical/archived specs and README with the verified navigation, popup and TUI behavior.
41. [x] Run focused and full gates, verify no more than 100 changed PR paths, then push and recheck CI before one CodeRabbit request; pre-fix head `b082d1e` has all CI checks passing and 100 changed paths.
42. [x] Add failing behavior regressions for delayed dialogs caused by omitted paused actions, pre-pause events applied during pause, same-page close reconciliation, resume-operation identity, sustained-navigation drain, unknown-ID `replace`, stale resume clock, and restart-error prefix fitting.
43. [x] Fix capture causality/publication/baseline and navigation-drain/resume/history behavior with the smallest implementation; keep event schema unchanged and preserve stop/discard behavior.
44. [x] Fix TUI resume-time clock adjustment and make restart-error sizing/rendering choose the optional prefix consistently from available rows.
45. [x] Reconcile canonical and archived specs/design/task claims with verified behavior; record review decisions and test evidence in apply-progress.
46. [ ] Run focused suites, `pnpm quality`, `pnpm test:coverage`, and `pnpm build`; verify the PR still has at most 100 changed paths, commit and push without force, then monitor all CI with a bounded timeout.
47. [ ] After CI passes and the account-wide one-hour CodeRabbit cooldown has elapsed, request one full review; verify findings before fixing applicable items and repeat without exceeding 100 changed paths or one review per hour.

## Verification log (2026-12-07)

- `pnpm quality`, `pnpm test:coverage` (98.15% statements, 94.15% branches) and `pnpm build` pass.
- The previously failing `human-input-pointer.test.ts` passes locally (12/12); post-push macOS CI is still required.
- Changed paths remain at 100; remote CI and CodeRabbit review are pending.
