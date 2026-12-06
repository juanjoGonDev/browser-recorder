# Delta for recording-capture

## Requirements

### Requirement: Resume reconciles the pages

When a live Back/Forward destination is absent from replay-visible history in the same direction, the traversal MUST be recorded as destination navigation so replay reaches the same URL; that destination then becomes a replay-visible entry. Native `go-back`/`go-forward` events MUST remain in use when replay-visible history contains the live destination in the same direction.

#### Scenario: Back enters history omitted during pause
- GIVEN a page at `/a` navigates to `/b` and `/c` while paused and resumes with one `goto /c`
- WHEN the user goes Back to `/b`
- THEN the recording stores destination navigation to `/b`, not a `go-back` that would reach `/a` during replay

#### Scenario: Back with aligned history
- GIVEN a page at `/a` navigates once to `/b` while paused and resumes
- WHEN the user goes Back to `/a`
- THEN the recording keeps the `go-back` event

#### Scenario: Traversal while paused
- GIVEN a page with recorded history `/a`, `/b`, `/c` goes Back to `/b` while paused and resumes
- WHEN the user goes Forward to `/c`
- THEN the recording stores destination navigation to `/c`

### Requirement: Restart the recording

A restart MUST NOT silently change the browser choice recorded for the run. If renewal resolves the original choice to a different browser, the new plan MUST be released and restart MUST fail without saving the fallback browser as the recording choice.

#### Scenario: Original browser becomes unavailable before restart
- GIVEN a recording started with Chrome and Chrome is no longer available when it restarts
- WHEN the planner resolves the request to bundled Chromium
- THEN the renewed plan is released and the restart reports failure while the recording retains its original browser choice
