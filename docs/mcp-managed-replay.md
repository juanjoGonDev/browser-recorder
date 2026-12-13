# Managed MCP replay and human handoff

Managed replay is for a recorded workflow that should retry only on a known
page state, then stop for a person when a candidate appears. It does not book an
appointment, bypass authentication, solve CAPTCHAs or keep a portal session
alive. A portal can still expire or reject a session unexpectedly.

## Safe setup

1. Use `clone_recording` to create a separate working copy. It requires the
   **Edit** permission and returns only the new slug, name and step count; it
   does not expose input values or event contents. Keep the original unchanged.
2. Edit the clone with `get_recording`, `validate_recording` and
   `update_recording`. Declare a date input if the earliest acceptable day must
   vary. For example, pass `from: "2027-01-24"` only if the recording declares
   an input named `from`. For this workflow, verify the recorded province is
   Almería (code 4); the tools do not infer or change portal-specific codes.
3. Wrap only the safe search/navigation actions in a `repeat`. Its `until`
   condition should recognize an eligible result. Every repeat in a managed
   recording must also have a `retryWhen` condition that recognizes the
   expected no-result page, and `ifExhausted` must be `fail`. An expired-session
   page, CAPTCHA, or unfamiliar page must not satisfy `retryWhen`. Managed
   replay pauses at the repeat step for human review instead of clicking again;
   ordinary replay still fails closed.
4. Do not put an appointment click, confirmation or submission after the
   matching repeat. A successful `until` pauses before later steps, but
   `continue_managed_replay` runs those remaining recorded steps. Review the
   clone's full step tree before starting.

Use the site's observed markup for result detection. A date predicate can check
for a day on or after the configured date. A morning-time check can use a text
predicate only when the exact text or attribute and its format have been
verified. There is no universal time selector or format; if the page does not
expose a stable value, leave time selection to the person in the open browser.
The engine can detect a configured condition, but it cannot infer a morning
preference from an unfamiliar page.

## Start, review and stop

`start_managed_replay` needs the **Replay** permission. It always uses a visible
browser and human timing. Its defaults are:

- `maxRepeatBodies`: 15 total repeat-body executions per session, including the
  first one; valid range 1–15, shared across every repeat.
- `minimumIntervalMs`: 60,000 ms between repeat bodies; valid range 60,000 ms
  to 24 hours.

The one-minute interval is a conservative default, **not** a known or certified
rate limit for any site. Choose a longer interval if needed. The budget limits
this session's repeat bodies, not unrelated one-shot calls in other server
processes.

Example, when the clone declares `from`:

```json
{
  "recording": "cita-huella-auto",
  "maxRepeatBodies": 15,
  "minimumIntervalMs": 60000,
  "inputs": { "from": "2027-01-24" }
}
```

The start result includes a `sessionId`. Call `get_managed_replay_status` to
check it. When a repeat's `until` condition matches, or its `retryWhen`
condition does not match, status becomes `paused` and the browser stays visible
with its temporary profile alive. The second case means the page was unexpected;
it does not mean an appointment was found. Review the page yourself. If
continuing, remember that `continue_managed_replay` runs the remaining recorded
steps; cancel instead if you do not want them executed. Cancel when finished to
stop the replay and release the profile.

The MCP server also cancels and awaits active managed sessions when its
connection shuts down. This releases the profile; it does not preserve a paused
browser across server restarts.
