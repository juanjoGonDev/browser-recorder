# Delta for recording-capture

## Requirements

### Requirement: Replay history follows actual browser entries

Replay-visible history MUST map each live history index to its current replay entry. When a new entry reuses a live index, older mappings for that index MUST be invalidated after forward-history truncation. A page-initiated reload represented by `wait-for-url` MUST keep the replay position unchanged; link and form navigations that add history entries MUST append a position.

#### Scenario: Action-triggered reload
- GIVEN replay-visible history `/start`, `/a`, `/b`
- WHEN an action-triggered reload of `/b` is recorded as `wait-for-url`
- THEN the replay history stays at `/b`, so Back is one `go-back` to `/a`

#### Scenario: Reused live index
- GIVEN a live history index already mapped to an earlier replay entry
- WHEN a distinct new entry takes that same index
- THEN the earlier mapping is invalidated and Back/Forward cannot select the stale replay entry

### Requirement: Pause preserves navigation-trigger context

Actions received while paused MUST remain unrecorded. If a paused DOM action causes a navigation that commits after resume before another recorded action on that page, the committed destination MUST be recorded as `goto`, not `wait-for-url`, because replay has no triggering action to wait on.

#### Scenario: Paused trigger commits after resume
- GIVEN a click is received while paused and its navigation commits after resume
- WHEN the commit is recorded
- THEN a `goto` to the committed URL is stored and no `wait-for-url` waits for the dropped click

### Requirement: Recording writes and final cleanup are serialized

All recording writes MUST be serialized. `saveNow()` MUST enqueue its write after earlier writes, expose its own failure to its caller, and leave the queue usable for later writes; `idle()` MUST wait for every queued write. Concurrent final release calls MUST await the same profile-cleanup completion, and the run MUST await that cleanup before publishing that it ended.

#### Scenario: Concurrent immediate writes
- GIVEN two `saveNow()` calls overlap while the first write is pending
- WHEN the first write completes
- THEN the second starts afterward and `idle()` remains pending until it also completes

#### Scenario: Concurrent final release
- GIVEN final plan release is already removing a profile copy
- WHEN another cleanup caller releases the same plan
- THEN both release calls finish only after that removal completes

#### Scenario: Run end waits for profile cleanup
- GIVEN the browser has finished and the final profile copy is still being removed
- WHEN stop, discard, or browser-close completion is reported
- THEN the run does not publish its closed update until profile cleanup completes

### Requirement: Restart publishes its reset before saving

A restart MUST publish the fresh empty capture state before awaiting the empty-draft save, so old capture state is cleared even when that save fails. The empty-draft save MUST still complete before target renewal.

#### Scenario: Empty-draft save fails
- GIVEN a crashed recording and the restart's empty-draft save fails
- WHEN restart rejects
- THEN subscribers have already received the empty reset state with the old crash notice cleared, and renewal has not started
