# Design

## Decisions

1. **Clone in the library service.** The library owns slug reservation, schema validation, atomic recording/script writes, and timestamps. The MCP adapter asks it to clone and returns only the new name, slug, and step count.
2. **Keep a managed session in the MCP composition adapter.** The MCP transport remains stateless about browser internals. A small in-memory registry owns each `LaunchedReplay`, reports a redacted status, and cancels all live sessions on shutdown.
3. **Use a runtime handoff marker, not a workflow action.** A repeat step already represents a bounded condition-driven loop. For managed sessions, the generated runtime pauses when its `until` condition holds, prints a fixed progress marker, and waits for an explicit resume or cancel command. The spawned process remains alive, so the visible browser and its temporary profile remain available during human review.
4. **Guard every automated retry.** A repeat may declare `retryWhen`. If the `until` condition is false and `retryWhen` is false, the runtime fails closed without running the body. Managed session startup rejects recordings with unguarded loops. This lets a workflow retry only on a known no-results page and stop on expired sessions or unknown pages.
5. **Apply a session-wide budget and interval.** Managed replay supplies a total repeat-body budget from 1 through 15 (15 by default) and a minimum interval of at least one minute between retry bodies. The runtime shares the budget across nested repeats. This is a conservative default, not a statement about the portal's actual rate limit.
6. **Keep one-shot replay intact.** The new managed session tools opt into the additional runtime controls. Existing `replay_recording` does not pause, retain its browser, or change its established limits.

## Runtime protocol

- Child stdout emits `::pause <step>` only when a managed repeat's success condition holds.
- The replay observer exposes paused state and sends `continue <step>` to resume. Existing `abort` remains the cancellation protocol.
- The MCP API returns an opaque run ID from start, provides status by ID, and supports continue/cancel. Status contains progress and step identifiers only, never page content or input values.
- At completion, failure, cancellation, or server shutdown, the existing replay cleanup releases the profile. A paused session intentionally retains it until resume/cancel/shutdown.

## Compatibility and security

- `retryWhen` is optional in persisted recordings so older recordings remain readable. Managed sessions require it on every repeat; ordinary replay retains legacy behavior.
- A clone gets a new slug, name, and timestamps; all browser, certificate assignment, input declarations, and event data remain local and are copied as-is.
- The per-session interval must be validated at the MCP boundary; max iterations cannot exceed 15.
- No retries run after a runtime failure. No real government site is used in tests.
- Date predicates can use the existing calendar-date condition; times are text on the real portal and need a verified selector/format before an automatic morning filter can be configured.

## Delivery forecast

One PR. Work in order: library clone, retry guard and generated runtime controls, replay observer/session lifecycle, MCP schemas/handlers/docs, then focused tests and full quality gates.
