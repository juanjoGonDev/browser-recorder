# Tasks

- [x] 1. Specify the managed-only pause contract for a false `until` and false `retryWhen`, retaining fail-closed behavior for ordinary replay.
- [x] 2. Add a failing managed runtime test proving the unexpected state pauses and the retry body does not run; retain a failing/green regression test for ordinary replay failure.
- [x] 3. Implement the managed handoff through the existing pause protocol without exposing page content or retrying.
- [x] 4. Update the managed replay guide and apply-progress reconciliation note.
- [x] 5. Run focused replay/MCP tests, then `pnpm quality`, `pnpm test:coverage`, and `pnpm build`.
- [x] 6. Add a failing strict edit-validation test for a repeat with `retryWhen`, then allow the optional guard and verify the full condition parses and saves.
