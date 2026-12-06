# Delta for recording-capture

## Requirements

### Requirement: Replay history follows actual browser entries

Replay-visible history MUST map each live history index to its current replay entry. When a new entry reuses a live index, older mappings for that index MUST be invalidated after forward-history truncation. A page-initiated reload represented by `wait-for-url` MUST keep the replay position unchanged; link and form navigations that add history entries MUST append a position.

A `wait-for-url` that replaces the current live entry MUST preserve the replay cursor. During a pause, the timeline MUST track discarded or replaced live entries even when the final URL is unchanged; resume MUST invalidate their stale replay mappings while keeping mappings for entries that remain in live history. When replay creates a page from an action, the first live entry for its opening URL MUST be mapped even though no separate navigation event is recorded. User-created pages MUST continue to open blank in replay.

When a paused action may have triggered a navigation, the trigger context MUST remain pending across unrelated recorded actions until the navigation is handled or the page closes. A delayed navigation that cannot be represented by the replay-visible history MUST be recorded as destination navigation. Aligned Back/Forward traversals and browser-started reloads MUST retain their native steps; navigation attributable to a recent recorded action MUST retain `wait-for-url`.

#### Scenario: Action-triggered reload
- GIVEN replay-visible history `/start`, `/a`, `/b`
- WHEN an action-triggered reload of `/b` is recorded as `wait-for-url`
- THEN the replay history stays at `/b`, so Back is one `go-back` to `/a`

#### Scenario: Reused live index
- GIVEN a live history index already mapped to an earlier replay entry
- WHEN a distinct new entry takes that same index
- THEN the earlier mapping is invalidated and Back/Forward cannot select the stale replay entry

#### Scenario: Waited replacement preserves the cursor
- GIVEN replay-visible history `/start`, `/a`, `/b`
- WHEN a recorded action replaces the current live entry `/b` with `/c` and the navigation is represented by `wait-for-url`
- THEN the replay cursor remains at the current position and a later Back to `/a` is one `go-back`

#### Scenario: Paused branch replaces an entry at the same URL
- GIVEN live history entries `/a`, `/b`, `/c` and the timeline is paused at `/c`
- WHEN the user goes Back to `/a`, creates a new `/c` entry at the reused live index, and resumes
- THEN stale mappings for the discarded/reused entries are invalidated even though the final URL is still `/c`
- AND later Back/Forward steps cannot select `/b` for the new `/c` entry

#### Scenario: Action-opened page records its first history entry
- GIVEN an action opens a popup at `/a` and replay obtains that popup from the action
- WHEN the popup later visits `/b` and returns Back to `/a`
- THEN replay history maps `/a` and records a native `go-back` to it
- AND a user-created tab still opens blank and records its first navigation explicitly

### Requirement: Pause preserves navigation-trigger context

Actions received while paused MUST remain unrecorded. If a paused DOM action causes a navigation that commits after resume before another recorded action on that page, the committed destination MUST be recorded as `goto`, not `wait-for-url`, because replay has no triggering action to wait on.

#### Scenario: Paused trigger commits after resume
- GIVEN a click is received while paused and its navigation commits after resume
- WHEN the commit is recorded
- THEN a `goto` to the committed URL is stored and no `wait-for-url` waits for the dropped click

#### Scenario: Unrelated action precedes a delayed paused navigation
- GIVEN a click is received while paused and its navigation remains pending after resume
- WHEN another action is recorded before the earlier navigation commits
- THEN the pending paused trigger is not discarded
- AND the committed destination is replayable without waiting for the omitted click

#### Scenario: Native traversal remains when replay history is aligned
- GIVEN replay-visible and live history both contain `/a` then `/b`
- WHEN a non-navigating action is received while paused, recording resumes, and the user goes Back to `/a`
- THEN the timeline records one native `go-back` rather than `goto`

#### Scenario: Recorded action still owns its navigation
- GIVEN the user records a navigation-causing action after resume
- WHEN its navigation commits within the existing action-attribution window
- THEN the timeline keeps `wait-for-url` for that recorded action rather than replacing it with destination navigation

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

### Requirement: Restart reports the renewed profile warnings

The launch-target renewal result MUST include warnings from the fresh plan. After renewal, recording updates MUST publish those warnings so the recording screen replaces warnings from the previous profile copy.

#### Scenario: Fresh profile produces a new warning
- GIVEN a recording whose original profile plan has no warning
- WHEN restart renews the plan and the new profile copy reports `source-running`
- THEN the recording update and screen show the renewed warning

### Requirement: Dialog responses belong to the browser and capture that opened the dialog

After awaiting a dialog response, the recording MUST discard the response if the run ended or the browser or capture has changed. It MUST NOT apply the old answer to a replacement capture.

#### Scenario: Previous browser dialog response finishes after restart
- GIVEN a dialog response is pending on the old browser while restart attaches a replacement browser
- WHEN the old response completes
- THEN it does not clear or answer a dialog owned by the replacement capture
