# Tasks: recording restart review follow-ups

1. [x] Add failing tests for reload/index replay mapping, navigation after a paused trigger, concurrent saves and cleanup, reset publication on save failure, stable dialog identity, and constrained recording banners.
2. [x] Fix replay-history reload semantics and reused live-index mappings; document the reconciliation in the prior archived design and canonical capture spec.
3. [x] Preserve paused DOM triggers through resume and use destination navigation for a post-resume commit with no recorded trigger.
4. [x] Serialize `saveNow()` writes and make overlapping final plan release calls await one shared cleanup; make run completion await that cleanup.
5. [x] Publish restart reset state before the empty-draft save while preserving save-before-renew ordering.
6. [x] Preserve dialog identity, keep crash/failure layouts within available rows, and state that restart keeps the same setup.
7. [x] Reconcile the canonical capture/TUI specs and archive this change with apply-progress notes.
8. [x] Run focused tests, `pnpm quality`, `pnpm test:coverage`, and `pnpm build`; record CI retry results and verification in apply-progress notes.
