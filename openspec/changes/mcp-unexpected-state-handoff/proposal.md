# Pause a managed replay on an unexpected state

## Why

A guarded repeat currently stops with an error when the expected retry-state condition is false. At the appointment portal, that can mean a session-expiry page or another state that the user wants to inspect manually. The visible browser should remain available instead of treating that as a retry or closing it.

## What changes

- In a managed replay only, a false `until` and false `retryWhen` condition pauses for human review, without running another retry body.
- Keep the strict recording-edit validator aligned with the repeat schema so it accepts the optional `retryWhen` guard.
- Keep the session and visible browser alive while paused; continue and cancel remain explicit MCP operations.
- Preserve fail-closed behavior for ordinary non-managed replay and preserve the no-retry behavior for unexpected states.

## Scope boundaries

- Never infer that an unexpected state means no appointments; it only triggers a human handoff.
- Never click, book, bypass authentication, bypass CAPTCHA, or evade session-expiry behavior automatically.
- Do not return page content or typed values in MCP status.
- Do not claim the configured minimum interval is the portal's actual rate limit.
