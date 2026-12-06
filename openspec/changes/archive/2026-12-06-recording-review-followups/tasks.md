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
