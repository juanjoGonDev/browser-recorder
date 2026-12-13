## Apply progress

- The managed-replay base change required a false `until` and false `retryWhen` to fail. This change intentionally supersedes that terminal behavior only in managed sessions: the retry body remains blocked, but the live browser pauses for human review.
- Non-managed replay remains fail-closed. The new tests and `docs/mcp-managed-replay.md` update are the reconciliation evidence.
