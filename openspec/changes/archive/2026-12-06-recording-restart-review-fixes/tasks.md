# Tasks: recording restart review fixes

1. [x] Add failing tests for choice-changing renewal, paused history gaps, restart completion state, failure status, and constrained confirmation; strengthen the flow test to start with events.
2. [x] Reject and release a renewed launch plan whose resolved browser choice differs from the original.
3. [x] Track replay-visible history entries separately from live browser indexes; use destination navigation when no matching replay entry exists.
4. [x] Preserve replacement-capture state when restart completes and show a non-recording failure status.
5. [x] Fit restart confirmation to its banner row budget without hiding `[y/N]`.
6. [x] Reconcile the active recording-capture and TUI specs with the implemented behavior.
7. [x] Run focused tests, `pnpm quality`, `pnpm test:coverage`, and `pnpm build`; record results in apply-progress notes.
8. [x] Make existing directory-symlink tests work on Windows without admin rights so verification gates can run.
9. [ ] Narrow the mTLS fixture's request socket before using TLS-only certificate APIs; preserve the integration assertion for the accepted client certificate and verify the CI type-aware lint plus focused tests.
