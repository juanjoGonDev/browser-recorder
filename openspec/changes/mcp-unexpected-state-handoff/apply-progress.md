## Apply progress

- The managed-replay base change required a false `until` and false `retryWhen` to fail. This change intentionally supersedes that terminal behavior only in managed sessions: the retry body remains blocked, but the live browser pauses for human review.
- Non-managed replay remains fail-closed. The new tests and `docs/mcp-managed-replay.md` update are the reconciliation evidence.
- Follow-up found a contract gap: `parse-workflow-steps.ts` and the MCP step schema accept `retryWhen`, but `parse-events-strict.ts` rejects it before recording parsing. Task 6 aligns this strict edit boundary with the frozen repeat contract; no replay behavior changes.
- The new strict-parser and MCP editing tests pass. A local MCP validate/update round-trip accepted and saved a guarded 15-iteration repeat as schema v3; no portal replay was run.
