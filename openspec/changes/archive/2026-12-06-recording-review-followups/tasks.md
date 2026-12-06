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
18. [x] Pin failed empty-snapshot save behavior and reconcile specs: live state resets, renewal waits for save, and the last successful disk draft is not discarded if persistence fails.
19. [x] Reserve restart-confirmation space only when needed; seed the no-change resume test with a prior event.
20. [x] Run focused tests plus full quality, coverage and build; record CI/review evidence, restore the archived OpenSpec path, and verify the PR remains at or below 100 changed paths.
