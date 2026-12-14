# Design

## Decisions

1. **Pause only when the managed-session handoff is enabled.** The MCP managed replay already has a human pause protocol and retains its visible browser/profile. If `until` is false and `retryWhen` is also false, use that pause rather than throwing and releasing the browser. Outside managed mode, preserve the existing failure.
2. **Never run the retry body for an unexpected state.** The body runs only when `retryWhen` holds. A guard mismatch enters the same paused-control path as a matched `until`, so the user must inspect the page before choosing continue or cancel.
3. **Do not reveal the reason by inspecting page content.** The existing status remains redacted and identifies only the repeat step/progress. The human sees the live browser; MCP gets no page text.
4. **Keep current attempt, interval, and exhaustion limits.** This only changes managed mismatch handling; it does not change the 15-body cap, one-minute minimum interval, or the required retry guard.
5. **Keep authoring and runtime contracts aligned.** The repeat parser and MCP step schema already accept `retryWhen`; strict validation of client-edited event trees must accept that same optional field, then let the recording parser validate its condition.

## Reconciliation

This intentionally revises the earlier managed-replay contract that failed on a retry-guard mismatch. The safety invariant is retained (no retry body on an unexpected state); the terminal behavior changes from failed run to paused human handoff in managed mode. Non-managed replay still fails. Update the managed replay guide and tests in this change.
