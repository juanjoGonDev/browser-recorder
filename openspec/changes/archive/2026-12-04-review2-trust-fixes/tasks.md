# Tasks

- [x] 1. Plan: proposal, tasks and delta specs (this change)
- [x] 2. A2-2: drop the cached master key when no vault file stands behind it (RED first)
- [x] 3. A2-4: restore the session-wide redirect window and pin both sides (RED first)
- [x] 4. A2-5: strip `;name=value` path parameters from recorded `wait-for-url` URLs (RED first)
- [x] 5. Gate: `pnpm quality`, `pnpm test:coverage`, `pnpm build`

## Notes

- A2-4: the session-wide rule was restored. A typed URL after a click in another
  tab stays a `goto`; the per-page redirect rule would have produced a wait
  that never fires on replay.
- A2-5: the step model has no optional-hop flag and the comparison lives in
  script-generation, so only the path-parameter normalization is done here. The
  replay-side strip and the "only the last hop is required" idea are follow-ups
  in `proposal.md`.
- A2-1, A2-3 and A2-6 are handled by other agents.
