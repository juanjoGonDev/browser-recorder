# MCP replay sessions with bounded retry and human handoff

## Why

MCP can edit recordings and run a replay, but it cannot safely make a new copy, bound repeated attempts for one run, or leave a visible replay paused for a person. A retry loop that only tests for a successful result can also mistake an expired session or an unexpected page for an empty result.

## What changes

- Add an MCP operation to clone a readable recording under a new name and slug without changing the source or returning stored values.
- Add a managed replay session with a total repeat budget capped at 15, a conservative configurable minimum interval between attempts, status lookup, resume and cancel operations.
- Let repeat steps declare a retry-state condition. Managed loops stop instead of retrying when neither the success condition nor the expected retry state is present.
- When a managed replay's repeat condition holds, pause before subsequent actions while keeping its visible browser and temporary profile alive for human review.
- Cancel active managed sessions and release their profiles when the MCP server shuts down.

## Scope boundaries

- Keep the existing one-shot replay behavior unchanged.
- Do not book appointments or bypass authentication, access controls, CAPTCHA, or session-expiry behavior.
- Do not claim that a default interval satisfies an unpublished portal rate limit. The caller can choose a longer interval.
- Appointment selectors and the exact morning-time predicate remain recording-specific; users must base them on observed page content. The handoff can pause on a candidate for human verification.
- No recording data, typed values, certificate material, or page text may be returned by the new operations.

## Delivery

One stacked pull request based on the current top PR, with test-first implementation and no direct push to `main`.
