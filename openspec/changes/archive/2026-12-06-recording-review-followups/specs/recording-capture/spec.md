# Delta for recording-capture

## Requirements

### Requirement: Replay history follows actual browser entries

Replay-visible history MUST map each live entry's stable CDP navigation-entry ID to its replay entry; the mutable history index MUST NOT be used as entry identity. If the ID is unknown or unmapped during native Back/Forward traversal, replay MUST fall back to destination navigation; a browser-started reload MUST remain `reload` regardless of its entry ID. A forced `goto` to the current replay URL MUST keep the replay cursor and rebind the live ID. A page-initiated reload represented by `wait-for-url` MUST keep the replay position unchanged; link and form navigations that add history entries MUST append a position.

A `wait-for-url` that replaces the current live entry MUST preserve the replay cursor. A new live entry MUST be included in replay history even when the page emits no timeline event, including same-URL `pushState`, except a same-URL push explained by a paused action that replay omits, which adds no position; a same-entry URL replacement MUST update the current URL without adding a position. During a pause, the timeline MUST track discarded or replaced live entries even when the final URL is unchanged; resume MUST invalidate their stale replay mappings while keeping mappings for entries that remain in live history. When replay creates a page from an action, the first live entry for its opening URL MUST be mapped even though no separate navigation event is recorded. User-created pages MUST continue to open blank in replay.

When a paused DOM action or dialog answer may have triggered a navigation, the trigger context MUST remain pending across unrelated recorded actions and unrelated native Back/Forward traversals until the navigation is handled or the page closes. A pending trigger MUST take precedence over a recent unrelated action when classifying a delayed page-initiated navigation; it MUST be recorded as destination navigation rather than `wait-for-url`. A page-initiated same-URL reload that fulfills a pending trigger MUST be replayable; a browser-started reload MUST retain its native `reload` step. When no paused trigger is pending, navigation attributable to a recent recorded action MUST retain `wait-for-url`. Answering a dialog while paused, including a native dialog-close answer, MUST remain unrecorded and mark its page as a pending navigation trigger. Each new paused action MUST re-arm that page's trigger even if an earlier action already caused a navigation during the same pause.

The pause gate MUST use when a page signal was received, not when asynchronous frame, locator, or navigation-history work later delivers it. Before completing resume, the browser session MUST drain committed navigation history reads already in flight and the ordered signals they enqueue. The drain MUST repeat queued-signal and navigation-reader passes until queued-signal, reader-registration, and navigation-report revisions are stable, or until one shared absolute one-second drain deadline expires (decision 31); resume then proceeds and reports delivered later keep their receipt-time pause and origin context. Every CDP history read MUST have a finite total deadline; when it expires, the navigation MUST still be reported with unknown entry identity so resume is not blocked. A DOM action received during a pause MUST remain unrecorded after resume and MUST retain its pending navigation-trigger context; an action received after resume MUST still be recorded. A delayed pre-pause signal MUST update only the affected page in the recorded baseline.

When resume reconciles a page opened by a recorded action during the pause, its `page-opened` event MUST preserve `cause: action` so replay obtains the popup from that action. A transient action-opened popup MUST be bound with `page-opened` and then closed with `page-closed`; a page opened without a recorded action MUST retain `cause: user` and replay blank, and a transient user-opened page MUST stay omitted.

### Requirement: Dialog answers after pause remain replayable

A dialog opened by an unrecorded paused action MUST remain answerable after resume, but its answer MUST NOT be stored. An answer after resume MAY be stored when its opening action was recorded before the pause.

#### Scenario: Action-triggered reload
- GIVEN replay-visible history `/start`, `/a`, `/b`
- WHEN an action-triggered reload of `/b` is recorded as `wait-for-url`
- THEN the replay history stays at `/b`, so Back is one `go-back` to `/a`

#### Scenario: Stable entry IDs survive index shifts
- GIVEN replay-visible entries have stable IDs but Chromium has shifted their history indexes
- WHEN traversal commits to an entry whose ID is mapped in replay history
- THEN its native traversal is kept without using the mutable index as identity
- AND an unknown or unmapped entry is recorded as destination navigation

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

#### Scenario: Forced goto to the current URL
- GIVEN the current replay entry is `/a`
- WHEN an omitted paused action is represented as `goto /a`
- THEN the replay cursor remains at `/a` and no phantom Back position is added

#### Scenario: Silent same-URL pushState is traversable
- GIVEN replay history is at `/a`
- WHEN the page creates a new same-URL `pushState` entry without a timeline event
- THEN replay history still contains that entry
- AND two live Back steps can be represented as two replay Back steps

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

### Requirement: Paused dialog answers remain navigation triggers

Answering a dialog while paused MUST remain unrecorded and MUST mark the answering page as a pending navigation trigger. Native dialog-close signals MUST do the same. A new paused action on a page MUST re-arm its trigger even if the page already navigated earlier during that pause; earlier branch reconciliation remains intact.

#### Scenario: Dialog answer navigates after resume
- GIVEN a dialog answer is given while paused
- WHEN the resulting navigation commits after resume
- THEN the destination is recorded as `goto`, not `wait-for-url`

#### Scenario: Second paused action follows a paused navigation
- GIVEN a page navigates after an earlier paused action
- WHEN another action is received on that page before resume
- THEN the later trigger remains pending for a subsequent navigation

#### Scenario: Pending trigger survives unrelated native traversal
- GIVEN a paused click has a delayed navigation pending after resume
- WHEN an unrelated browser Back is recorded before that navigation commits
- THEN the pending trigger remains and the later destination is recorded as `goto`

#### Scenario: Pending trigger survives a recent unrelated action
- GIVEN a paused click has a delayed navigation pending after resume
- WHEN another recorded action occurs on that page before the delayed navigation commits
- THEN the destination is recorded as `goto` rather than waiting for the omitted click

#### Scenario: Page-initiated reload fulfills a paused trigger
- GIVEN a paused action causes the page to reload its current URL after resume
- WHEN the page-initiated reload commits
- THEN the same-URL navigation is replayable as a destination step
- AND a browser-started reload remains a `reload` event

#### Scenario: Queued paused click arrives after resume
- GIVEN a click is received while paused but locator work delays delivery
- WHEN the click is delivered after resume
- THEN it remains unrecorded and its navigation trigger remains pending
- AND a click received after resume is recorded

#### Scenario: Recorded-action popup opens during pause
- GIVEN a recorded click opens a popup after the user pauses
- WHEN resume reconciles the popup
- THEN its `page-opened` event retains `cause: action`
- AND an untriggered user-opened page retains `cause: user`

#### Scenario: Rebinding clears duplicate stable IDs
- GIVEN one live-entry ID is present in an earlier replay position
- WHEN the current position is rebound to that ID
- THEN that ID maps only to the current replay position

#### Scenario: Failed empty-draft save preserves last successful disk draft
- GIVEN the reset publishes an empty live capture after a prior successful save
- WHEN the empty-snapshot write of `recording.json` fails
- THEN restart rejects before renewal and the live capture stays empty
- AND the last successful persisted draft remains unchanged on disk

### Requirement: Review race fixes preserve pause and navigation identity

Page signals are classified by receipt time even if queued work processes them later. A dialog-close answer received while paused is not stored, but keeps its page as a pending navigation trigger. Ambiguous CDP history snapshots produce unknown entry identity; actual page URLs, including path parameters, are stored in replay history while normalized `wait-for-url` values remain in the event.

#### Scenario: Action-opened popup stays tied to its action
- GIVEN a popup opened by a recorded action while the run is paused
- WHEN resume reconciles the popup at the URL produced by that action
- THEN the popup keeps `cause: action` and no redundant `goto` is appended

### Requirement: Managed profiles survive recording restart

A managed profile remains persistent across restart. A copied real profile is copied again for the new session, and an ephemeral profile starts empty; restart does not delete managed user data.
