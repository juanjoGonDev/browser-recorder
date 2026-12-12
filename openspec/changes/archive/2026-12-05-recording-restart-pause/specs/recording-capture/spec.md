# Delta for recording-capture

## MODIFIED Requirements

### Requirement: Monotonic offsets

Every event MUST carry `offsetMs` from session start, measured with a monotonic clock at Node receipt; offsets MUST be non-decreasing. Time spent paused MUST NOT count: `offsetMs` is measured from the start of the current run minus the total paused time, and `durationMs` MUST equal the elapsed time minus the total paused time. A pause still open when the recording stops, or when the browser closes, MUST be closed at that instant: `durationMs` is frozen at the pause start and no paused time leaks into it. After a restart the clock starts again from zero.

#### Scenario: Clock jump
- GIVEN the wall clock moves backward during recording
- WHEN events are stored
- THEN offsets remain non-decreasing

#### Scenario: Pause leaves no gap
- GIVEN an event at 1000 ms, a pause of 30000 ms, and then a click
- WHEN the click is stored after the resume
- THEN its `offsetMs` is the 1000 ms plus only the active time since the resume, never 31000 ms or more

#### Scenario: Several pauses add up
- GIVEN two pauses of 10 s and 20 s with 5 s of active time in between and 2 s before and after
- WHEN the recording stops
- THEN `durationMs` is 9000 ms (2 s + 5 s + 2 s of active time; the paused 30 s never counts)

#### Scenario: Stop while paused
- GIVEN a recording paused at 4000 ms of active time and 60 s of wall time later the user presses `s`
- WHEN the recording is saved
- THEN `durationMs` is 4000 ms

#### Scenario: Browser closed while paused
- GIVEN a recording paused at 4000 ms of active time
- WHEN the browser closes 60 s later and the session ends
- THEN the saved status is complete and `durationMs` is 4000 ms

## ADDED Requirements

### Requirement: Pause and resume

The recording MUST support a pause that can be toggled. The run MUST NOT append to the timeline, nor write to the draft, an event for any signal received while paused, whatever the page does (clicks, typing, scrolls, navigations, opened or closed tabs, hovers). A signal received before the pause but applied during it MUST still be recorded and saved. The run MUST still track each page's current URL and which pages are open while paused. The recording MUST report whether it is paused so that views can show it. Pausing an already paused run, or resuming a run that is not paused, MUST do nothing. Pause is not available once the recording has ended or while it is restarting. A restart always begins unpaused. The format MUST NOT change: `schemaVersion` stays 2 and no field is added to saved events.

#### Scenario: No events while paused
- GIVEN a recording paused
- WHEN a click, a typed value, a scroll and a navigation signal arrive
- THEN the timeline and the saved draft hold no new event

#### Scenario: Toggle is idempotent
- GIVEN a run that is already paused
- WHEN pause is requested again
- THEN nothing changes and the clock is not shifted twice

#### Scenario: Resume without pause
- GIVEN a run that is not paused
- WHEN resume is requested
- THEN no event is added and the clock does not move

#### Scenario: Schema unchanged
- GIVEN a recording that was paused and resumed
- WHEN it is saved
- THEN `schemaVersion` is 2 and every event has only the fields it had before this feature

### Requirement: Resume reconciles the pages

When the recording resumes, the run MUST compare, for every page, what the timeline recorded last with the state tracked while paused, and MUST append the events that bring the timeline up to date, once per difference and at the resume instant: a page whose URL changed gets one `goto` to its current URL; a page opened while paused gets one `page-opened` (its URL is `about:blank`) followed by one `goto` to its current URL when that is not `about:blank`; a page closed while paused gets one `page-closed`. A page that did not change gets nothing. A page that opened and closed while paused gets nothing. Several navigations of one page while paused yield one `goto`, to the last URL. While there is no browser (a restart under way or after a failed restart) `pause` and `resume` MUST do nothing, and `durationMs` MUST be 0, so `stop()` after a failed restart saves an empty recording with duration 0. The reconciliation events MUST carry offsets that respect "Monotonic offsets".

#### Scenario: Navigation while paused
- GIVEN a page recorded at `https://a.test/` that navigates to `https://a.test/next` and then `https://a.test/final` while paused
- WHEN the recording resumes
- THEN exactly one `goto` to `https://a.test/final` is appended

#### Scenario: Tab opened while paused
- GIVEN a new page that opens while paused
- WHEN the recording resumes
- THEN one `page-opened` for it is appended

#### Scenario: Tab closed while paused
- GIVEN a recorded page that closes while paused
- WHEN the recording resumes
- THEN one `page-closed` for it is appended

#### Scenario: Opened and closed while paused
- GIVEN a page that opens and closes during the pause
- WHEN the recording resumes
- THEN no event is appended for it

#### Scenario: Nothing changed
- GIVEN a pause and a resume with no page activity
- WHEN the recording resumes
- THEN no event is appended

### Requirement: Stale hovers are dropped after a resume

Hovers that the page traced before the resume MUST NOT be stored after it. Only `hover` events are dropped by age (a hover whose trace began before the resume instant); other event kinds are never dropped by age and keep their late reports. The first action after a resume MUST emit `hover` only for elements entered after the resume, under the rules of "Deterministic hover".

#### Scenario: Hover traced before the pause
- GIVEN the pointer entered menu M before the pause and the user clicks an item of M right after the resume without leaving it
- WHEN the click is stored
- THEN no `hover` on M is stored before it

#### Scenario: Hover after the resume
- GIVEN the pointer enters menu M after the resume and the user clicks an item of M
- WHEN the click is stored
- THEN a `hover` on M is stored before the click

### Requirement: Dialogs while paused

A JavaScript dialog that opens while paused MUST still be answerable from the TUI and the page MUST NOT stay blocked. Answering it MUST NOT append any event while paused. The dialog event that would have been recorded is lost, not deferred to the resume. After resume, an answer is recorded only when the dialog's opening action was recorded before the pause; a dialog opened by an omitted paused action remains unrecorded even when its timer opens the dialog after resume.

#### Scenario: Answer while paused
- GIVEN a paused recording and a page that opens a confirm dialog
- WHEN the user answers it
- THEN the dialog is answered in the browser and no dialog event is stored

#### Scenario: No deferred dialog event
- GIVEN a dialog answered while paused
- WHEN the recording resumes
- THEN no dialog event appears in the timeline

#### Scenario: Opened while paused, answered after the resume
- GIVEN a dialog that a recorded action from before the pause opened while paused, still pending
- WHEN the recording resumes and the user answers it
- THEN the dialog event is stored

### Requirement: Certificate requests while paused

Client certificate requests detected while paused MUST still be collected under "Certificate requests collected and saved", so a pause never hides a site that asked for a certificate.

#### Scenario: Request while paused
- GIVEN a paused recording
- WHEN `https://secure.test` asks for a client certificate
- THEN `certificateRequests` holds `https://secure.test` after the save

### Requirement: Restart the recording

The recording MUST support a restart that discards everything captured and records again with the same setup. A restart MUST: keep the recording's slug, name, start URL, browser, profile mode and `createdAt`; close the running browser first and release the profile copy of that run; open a new browser with the same profile mode (a managed profile keeps its state, a copy-of-real profile is copied again from the real profile on each restart, and an ephemeral profile starts empty); reuse the already prepared certificate without unlocking the vault again and without asking for the password; reset the timeline, the pending dialog, the collected certificate requests and their save tracker; overwrite the draft at once with an empty snapshot (no events, no `certificateRequests`) so the old events are not on disk; restart the elapsed clock at zero; and start unpaused. A start URL that is empty MUST open a blank page, as the first launch does. The run MUST stay active and the TUI MUST stay on the recording screen. The page ids, the dialog registry and the navigation state are per browser session and MUST NOT carry over. Restart MUST NOT be available once the recording has ended or while a stop or another restart is in progress. The run does not require a pause to restart; the TUI offers the restart key only while the recording is paused or after a failed restart.

#### Scenario: Restart keeps the identity
- GIVEN a recording `demo` with 5 events, URL `https://a.test/`, browser chrome and a certificate
- WHEN it restarts
- THEN the same slug, name, URL and browser are used for the new browser and the saved `createdAt` is unchanged

#### Scenario: Empty draft at once
- GIVEN a recording with 5 events saved in the draft
- WHEN the restart succeeds
- THEN the draft on disk holds zero events and no `certificateRequests` before any new event arrives

#### Scenario: Timeline and pending dialog reset
- GIVEN a recording with events, a pending dialog and a collected certificate request
- WHEN the restart succeeds
- THEN the timeline is empty, the pending dialog is absent and the collected requests are empty, and a later save writes only what the new session captured

#### Scenario: Certificate request tracker reset
- GIVEN a certificate request already saved for `https://secure.test`
- WHEN the restart succeeds and the same origin asks again
- THEN the request is collected and saved again

#### Scenario: Clock restarts
- GIVEN a recording at 20 s of elapsed time
- WHEN the restart succeeds and 2 s pass
- THEN the first event has an offset of about 2 s and `durationMs` of an immediate stop is about 2 s

#### Scenario: Restart while paused
- GIVEN a paused recording
- WHEN the restart succeeds
- THEN the new run is not paused and records events

#### Scenario: Empty start URL
- GIVEN a recording whose start URL is empty
- WHEN it restarts
- THEN the new browser opens a blank page, the same as the first launch

#### Scenario: Certificate is not unlocked again
- GIVEN a recording with an unlocked certificate
- WHEN it restarts
- THEN the vault is not asked for a password and the same in-memory certificate is handed to the new browser

#### Scenario: Fresh profile copy
- GIVEN a recording whose profile mode is a copy of a real profile
- WHEN it restarts
- THEN the previous copy is released and a new copy is made from the real profile before the new browser opens; the real profile is never modified

#### Scenario: Not available after the end
- GIVEN a recording that has ended
- WHEN a restart is requested
- THEN nothing is relaunched

#### Scenario: Restart while stopping
- GIVEN a stop in progress
- WHEN a restart is requested
- THEN nothing is relaunched

### Requirement: Restart failure state

When the new browser cannot start (profile locked, timeout, browser missing, any launch failure) the run MUST report the failure and stay alive in a failed state: the old browser is already closed, the timeline and draft stay empty as the restart left them, and the failure message MUST be available to the TUI. No retry is automatic. The owner can restart again, and each request makes exactly one attempt with no limit and no backoff, or discard the recording. A later success leaves the failed state, clears the message and behaves as a restart. The TUI offers no stop key in the failed state, but `stop()` (Ctrl+C) still saves the empty snapshot as a recording and ends. The profile copy a failed attempt made MUST be released no later than the next restart or the end of the run, and exactly once.

#### Scenario: Launch fails
- GIVEN a restart where the new browser fails with a locked profile
- WHEN the failure is reported
- THEN the run is in a failed state with the failure message, the old browser is closed and no automatic retry runs

#### Scenario: Retry succeeds
- GIVEN a failed restart
- WHEN the owner restarts again and the launch succeeds
- THEN the failed state and its message are cleared and the recording runs with an empty timeline

#### Scenario: Retry fails again
- GIVEN a failed restart
- WHEN the owner restarts again and the launch fails again
- THEN the new failure message replaces the old one, exactly one attempt was made, and the run stays failed

#### Scenario: Many failures
- GIVEN five failed restarts in a row
- WHEN the sixth restart is requested
- THEN it is attempted like the first, with no delay and no refusal

#### Scenario: Discard after failure
- GIVEN a failed restart
- WHEN the owner discards the recording
- THEN the draft is deleted, the certificate is released and nothing is relaunched

#### Scenario: Failed attempt releases its profile copy
- GIVEN a restart that made a profile copy and then failed to launch
- WHEN the owner restarts again or the run ends
- THEN that copy is released, exactly once, at the latest then

### Requirement: Certificate trust and plan release per run

Across restarts, the trust the run set up for the certificate (the CA restore of "Server trust completion for certificate recordings") MUST be restored exactly once, when the run ends (stop, browser closed, discard or failure to recover), not at each restart and not twice. Each launch plan, the first and one per restart, MUST be released exactly once: the plan of a run is released when it is closed for a restart, and the last plan when the run ends. The prepared certificate MUST stay in memory only for the run and be released with the run. An unrelated recording without a certificate MUST behave as before.

#### Scenario: Restore once across restarts
- GIVEN a certificate recording restarted twice and then stopped
- WHEN the run ends
- THEN the CA restore ran exactly once, after the last browser closed

#### Scenario: Plan released once each
- GIVEN a recording restarted once and then stopped
- WHEN the run ends
- THEN two plans were created and each was released exactly once

#### Scenario: Discard after restarts
- GIVEN a recording restarted once and then discarded
- WHEN the discard completes
- THEN the CA restore ran once and the last plan was released once

#### Scenario: Browser closes after a restart
- GIVEN a recording restarted once
- WHEN the new browser closes by itself
- THEN the session ends and the last plan is released once and the CA restore ran once

#### Scenario: Stop or discard from the failed state
- GIVEN a certificate recording whose restart failed
- WHEN the run ends by `stop()` (Ctrl+C) or discard
- THEN the CA restore ran exactly once and the last plan was released exactly once

#### Scenario: Server trust unchanged
- GIVEN a certificate recording that is never restarted
- WHEN it stops
- THEN the trust restore and the plan release behave exactly as before this change

### Requirement: Page crash signal

When a page of the recorded browser crashes, the capture MUST raise a crash signal for that page. The run MUST keep a notice that a page crashed until the next restart, stop or discard; capture on the other pages MUST continue unaffected, and a crash MUST NOT end the session or save the recording by itself. A second crash keeps the notice. The notice is cleared by a restart (including a failed one) and by the end of the run.

#### Scenario: Crash raises the notice
- GIVEN a recording in progress
- WHEN a page emits `crash`
- THEN the run reports that a page crashed and the session stays active

#### Scenario: Other pages keep recording
- GIVEN two open pages and one of them crashes
- WHEN the other page is clicked
- THEN the click is stored

#### Scenario: Notice stays
- GIVEN a crash notice
- WHEN more events arrive and 30 s pass
- THEN the notice is still reported

#### Scenario: Restart clears the notice
- GIVEN a crash notice
- WHEN the restart succeeds
- THEN the notice is cleared

#### Scenario: Crash while paused
- GIVEN a paused recording
- WHEN a page crashes
- THEN the notice is reported and no event is stored
