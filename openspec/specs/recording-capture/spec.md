# Delta for recording-capture

## Requirements

### Requirement: Event coverage

The system MUST capture clicks (left/middle/right, modifiers), dblclick, check (with the resulting `checked` state, so unchecking is a `check` with `checked: false`), fill, select, key presses and modifier shortcuts, scroll, drag and drop, file inputs (file names), dialogs (accept/dismiss, prompt text), goto/wait-for-url, reload, go-back, go-forward, new tab, page close, in the main frame and in iframes, including cross-origin iframes that run in their own process.

#### Scenario: Modified right click
- GIVEN a recording session on a page with a button
- WHEN the user Shift+right-clicks the button
- THEN one click event is stored with button `right` and modifiers `["Shift"]`

#### Scenario: Checkbox state
- GIVEN an unchecked checkbox
- WHEN the user clicks it, then clicks it again
- THEN events `check` with `checked: true` then `check` with `checked: false` are stored, not plain clicks

#### Scenario: Dialog
- GIVEN a page that opens a `prompt`
- WHEN the user types "abc" and accepts
- THEN a dialog event with action `accept` and prompt text `abc` is stored

#### Scenario: Dialog answered in the browser window
- GIVEN a headed browser that shows its own native dialog next to the recorder's prompt
- WHEN the user answers it in the browser window instead of the recorder
- THEN the same dialog event (action, prompt text) is stored and the recorder's prompt closes

#### Scenario: Scroll inside a shadow root
- GIVEN a page whose scrollable box lives inside an open shadow root (also nested ones, roots attached after load, and shadow roots of an iframe)
- WHEN the user scrolls the box with the wheel
- THEN one scroll event is stored with the final `scrollLeft`/`scrollTop` and a locator that Playwright resolves across the shadow boundary (for example `#box`), and the page's main world is untouched

#### Scenario: Scroll inside a closed shadow root
- GIVEN a scrollable box inside a closed shadow root
- WHEN the user scrolls it
- THEN no scroll event is stored: a closed root is unreachable from the isolated world and Playwright locators do not pierce it (documented limitation)

#### Scenario: Cross-origin iframe
- GIVEN a page with an iframe from another site (it runs in its own process)
- WHEN the user clicks inside that iframe
- THEN a click event is stored whose target carries the iframe selector in its frame path

### Requirement: Navigation fidelity

The system MUST record reload, go-back and go-forward as distinct events and MUST NOT drop navigations to the same URL. A main-frame navigation MUST be classified by who started it:

- Page-initiated: the page requested the navigation in the same tab immediately before it started (link, form submission, script assignment, script reload, redirect chain started by the page). A requested navigation for a new tab, a new window or a download does not count, and a request the page cancelled MUST NOT carry over to a later navigation the user starts.
  - To a different URL: the system MUST record a `wait-for-url` event, however long after the previous navigation or action it commits.
  - A reload or navigation to the same URL: the system MUST record a `wait-for-url` event for that same URL when the user performed a recorded action on that same page since its previous navigation, and MUST record no step otherwise. An action received while paused is not a recorded action and MUST follow the resume reconciliation rule instead. An action in another tab MUST NOT count, and the action window that attributes a navigation or a new tab to a recent action stays session-wide.
- Not page-initiated (browser-started: typed URL, `goto`, reload from the browser): reload-type navigations MUST be recorded as `reload`; other navigations follow the time-window rule below.
- No page signal (cause not captured, for example a top-frame navigation started inside an out-of-process iframe): the time-window rule below applies unchanged.

Same-document navigations (history push or replace, fragment change) remain classified by time. Back and forward remain `go-back` and `go-forward`. Replay history MUST map each live entry's stable CDP navigation-entry ID to at most one replay position; the mutable history index MAY confirm traversal direction but MUST NOT identify an entry. Rebinding the current position MUST clear the same non-null ID from every other position. For native Back/Forward traversal, an unknown or unmapped destination ID MUST fall back to `goto` rather than risking native traversal. A browser-started reload MUST remain `reload` regardless of its entry ID. A forced `goto` to the current replay URL MUST preserve the replay cursor and rebind the current live entry ID. A `wait-for-url` that replaces the current live entry MUST preserve the replay cursor, and a reload represented by `wait-for-url` MUST NOT append a replay-history position because reload adds no browser entry. A new live entry MUST be added to replay history even when no timeline event is emitted, including a same-URL `pushState`, except a same-URL push explained by a paused action that replay omits, which adds no position; a same-entry URL replacement MUST update the current URL without adding a position. While paused, discarded or replaced live entry IDs MUST be tracked and invalidated on resume even when the final URL is unchanged; entries that remain live MUST keep their mappings. A paused `location.replace` (a new entry ID at the unchanged index, below the history cap) MUST invalidate only the replaced entry, exactly as an active capture classifies it as `replace`; only a push that opens a new branch also invalidates the forward entries. A cross-document commit MUST be reported with its full URL, fragment included, so it matches the URL of its history entry. A page opened by a recorded action MUST map the first live entry for its opening URL, even when the opening navigation event is omitted; a user-opened page MUST still replay blank. Recordings saved before this change keep their steps unchanged; `schemaVersion` stays 2.

#### Scenario: Reload
- GIVEN the page is at `https://a.test/x`
- WHEN the user reloads it from the browser
- THEN a `reload` event is stored and no `goto` is emitted

#### Scenario: Back and forward
- GIVEN history `/a` then `/b`
- WHEN the user goes back then forward
- THEN events `go-back` then `go-forward` are stored, and no `wait-for-url` duplicates them

#### Scenario: Action-triggered reload preserves replay history
- GIVEN replay-visible history `/start`, `/a`, `/b`
- WHEN an action-triggered reload of `/b` is stored as `wait-for-url`
- THEN the replay position stays at `/b` and Back records one `go-back` to `/a`

#### Scenario: Stable entry IDs survive index shifts
- GIVEN replay-visible entries have stable IDs but Chromium has shifted their history indexes
- WHEN traversal commits to an entry whose ID is mapped in replay history
- THEN its native traversal is kept without using the mutable index as identity
- AND an unknown or unmapped traversal entry is recorded as destination navigation
- AND a browser-started reload remains `reload` regardless of its entry ID

#### Scenario: Forced goto to the current URL
- GIVEN the current replay entry is `/a`
- WHEN an omitted paused action is represented as `goto /a`
- THEN the replay cursor stays at `/a` and no phantom Back position is added

#### Scenario: Silent same-URL pushState is traversable
- GIVEN replay history is at `/a`
- WHEN the page creates a new same-URL `pushState` entry without a timeline event
- THEN replay history still contains that entry
- AND two live Back steps can be represented as two replay Back steps

#### Scenario: Action-triggered navigation without a page signal (time-window fallback)
- GIVEN a click causes a main-frame navigation within 1000 ms (a redirect within 1500 ms of the previous navigation counts the same) and the page did not request that navigation
- WHEN the main frame navigates
- THEN a `wait-for-url` event follows the click; a navigation with no preceding action and no page request yields `goto`

#### Scenario: Form auto-submitted late
- GIVEN the page loaded at `https://a.test/login` and, 2.5 s after that navigation with no user action in between, a script submits a form to `https://a.test/saml`
- WHEN the main frame commits the navigation
- THEN a `wait-for-url` event for `https://a.test/saml` is stored and no `goto` is emitted

#### Scenario: Redirect page-initiated at 3.7 s
- GIVEN the page navigated to `https://a.test/saml` and, 3.7 s later, its script sets `location` to `https://b.test/idp`
- WHEN the main frame commits the navigation
- THEN a `wait-for-url` event for `https://b.test/idp` is stored

#### Scenario: Self-reload without an action
- GIVEN the start page `https://a.test/` loaded and the user did nothing
- WHEN, 1.2 s later, the page calls `location.reload()`
- THEN no step is stored for that reload

#### Scenario: Click followed by a script reload
- GIVEN the user clicked a button on `https://a.test/` after that page's navigation
- WHEN the page calls `location.reload()` as a result
- THEN a click event then a `wait-for-url` event for `https://a.test/` are stored and no `reload` is emitted

#### Scenario: Self-reload after an action in another tab
- GIVEN page1 loaded at 0 s, page2 was opened and the user clicked in page2 at 59.7 s
- WHEN page1 reloads itself at 60 s
- THEN no step is stored for page1's reload

#### Scenario: Self-reload after an action on the same page
- GIVEN the user clicked on page1 after its previous navigation
- WHEN page1 reloads itself
- THEN a `wait-for-url` event for page1's URL is stored

#### Scenario: Typed URL
- GIVEN the page is at `https://a.test/`
- WHEN the user types `https://a.test/other` in the address bar, 5 s after the previous navigation
- THEN a `goto` event is stored (the page requested nothing)

#### Scenario: Cancelled request does not carry over
- GIVEN the page requested a navigation that it then cancelled
- WHEN the user starts a different navigation afterwards by typing a URL
- THEN that navigation is not treated as page-initiated and is recorded as `goto` (or by the time-window rule)

#### Scenario: New tab, window or download request does not count
- GIVEN the page requests a navigation that opens a new tab, a new window or a download
- WHEN the current tab later navigates for another reason without a page request
- THEN the current tab's navigation is classified by the no-page-signal rules, not as page-initiated

#### Scenario: Same-document navigation stays time-based
- GIVEN the page changes the fragment or calls `history.pushState`
- WHEN the navigation is classified
- THEN the time-window rule decides, not the page-initiated rule

### Requirement: Coalescing

Consecutive fills on the same locator MUST merge into one event keeping the last value and the offset of the last input; consecutive selects likewise; consecutive `wait-for-url` events on the same page and origin likewise, while a `goto` followed by its redirect `wait-for-url` keeps both. A `wait-for-url` whose origin differs from the previous one, or whose URL cannot be parsed, MUST NOT merge: cross-origin hops stay as separate steps, so the saved recording still exposes every https origin of the chain (see the Certificate origin derivation requirement in `script-library`).

#### Scenario: Typing
- GIVEN the user types "h", "he", "hey" into one input
- WHEN capture finishes
- THEN one fill event with value `hey` and the offset of the last input exists

#### Scenario: Interleaved target
- GIVEN fill on input A, fill on input B, fill on input A
- WHEN capture finishes
- THEN three fill events exist

#### Scenario: Hover on the acted-on element
- GIVEN a hover on target T immediately followed by a click, dblclick, check, fill or select on T (the label of a control counts as the control)
- WHEN capture finishes
- THEN only the action is stored, no hover

#### Scenario: Page-initiated chain keeps intermediate origins
- GIVEN the user clicks "Entrar" and the page chain navigates `https://sede.test/icp/acEntrada`, `https://pasarela.clave.test/Proxy2/ServiceProvider`, `https://pasarela-ident.clave.test/IdP2/AuthenticateCitizen`, then `https://sede.test/icp/acEntrada`, all page-initiated on the same page
- WHEN capture finishes and the recording is saved
- THEN the saved recording still contains the three hosts' https origins (`https://sede.test`, `https://pasarela.clave.test`, `https://pasarela-ident.clave.test`), the replay still waits for the final page, and the steps keep one wait per consecutive same-origin run

### Requirement: Locator selection

The system MUST choose the first unique locator in order: testid, role+name, label, placeholder, non-dynamic `#id`, exact text, stable CSS path. Uniqueness MUST be verified in-page at capture time.

#### Scenario: Duplicate id fallback
- GIVEN two elements share `id="x"` and one has a unique label
- WHEN the user clicks it
- THEN a label-derived locator is stored, never `#x`: role+name when the element has an implicit role (it outranks label), otherwise the label locator

#### Scenario: Dynamic id
- GIVEN an element id matching a generated pattern (e.g. `:r1:`) and no other unique attribute
- WHEN clicked
- THEN a stable CSS path locator is stored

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

### Requirement: Deterministic hover

Before a click on target T the system MUST emit `hover` only for (1) the outermost ancestor of T (excluding html/body) entered since the previous action, and (2) the last entered non-ancestor element during whose hover a DOM mutation occurred. A DOM mutation within the activation window (named constant, 300-500 ms) after a click or keyboard activation MUST be attributed to that action and MUST NOT count for rule 2. Rule 1 is unchanged.

#### Scenario: CSS menu
- GIVEN a hidden item inside a menu revealed by `:hover`
- WHEN the user hovers the menu then clicks the item
- THEN a hover on the menu is stored before the click

#### Scenario: No noise
- GIVEN the pointer crosses unrelated elements without DOM mutation
- WHEN the user clicks T
- THEN no hover is stored for them

#### Scenario: Click opens a modal under a resting pointer
- GIVEN the pointer rests over element H and a click opens a modal within the activation window
- WHEN the user then clicks a control inside the modal
- THEN no hover on H is stored

#### Scenario: Keyboard activation opens a modal
- GIVEN the pointer rests over H and a key press (Enter) opens a modal within the window
- WHEN the user then clicks inside the modal
- THEN no hover on H is stored

#### Scenario: Legitimate popover outside the window
- GIVEN the user enters element P and a JS handler opens a popover after the activation window has elapsed
- WHEN the user clicks an item in the popover
- THEN a hover on P is stored before the click

#### Scenario: Rule 1 unchanged
- GIVEN the user enters a container C then clicks a descendant T of C within the activation window of a previous click
- WHEN capture finishes
- THEN a hover on C (outermost ancestor of T) is still stored

### Requirement: Interrupted recording safety

The system MUST persist `recording.json` on Ctrl+C, browser or last-page close, and shortly after each event (saves are debounced by 250 ms so a typing burst writes once) via atomic write (temp file then rename). All writes MUST be serialized: `saveNow()` MUST queue after prior writes, return its own error, and leave the queue usable; `idle()` MUST wait for every queued write. Ending the run MUST await final launch-plan cleanup before publishing that it is closed.

#### Scenario: Ctrl+C
- GIVEN a recording with 5 events
- WHEN the user presses Ctrl+C
- THEN `recording.json` holds the 5 events and the process exits cleanly

#### Scenario: Browser closed
- GIVEN a recording in progress
- WHEN the user closes the browser window
- THEN the session ends, the file is saved and the library is shown

#### Scenario: Crash mid-write
- GIVEN a write fails between temp write and rename
- WHEN the file is read next
- THEN the previous valid `recording.json` is intact

#### Scenario: Concurrent immediate writes
- GIVEN two `saveNow()` writes overlap while the first is pending
- WHEN the first write finishes
- THEN the second starts afterward and `idle()` remains pending until it finishes

### Requirement: Sensitive input flag

Password inputs MUST be flagged in the event; values are stored in plain text.

#### Scenario: Password
- GIVEN a `type=password` input
- WHEN the user fills it
- THEN the fill event has `isSensitive: true`
### Requirement: Patchright persistent context

Recording MUST launch through Patchright `launchPersistentContext` using the resolved profile directory and browser executable, headed, with `viewport: null` and no custom user agent or headers.

#### Scenario: Stored browser
- GIVEN browser `brave` and mode `managed`
- WHEN recording starts
- THEN the context launches with Brave's executable and the managed directory

#### Scenario: Fallback
- GIVEN the requested browser is not installed
- WHEN recording starts
- THEN it launches the bundled Chromium and surfaces the fallback warning

### Requirement: No leaking CDP domains

Our CDP sessions MUST NOT send `Runtime.enable` or `Console.enable`; isolated-world capture MUST work without them, including in cross-origin iframes.

#### Scenario: Protocol trace
- GIVEN a headless session that records a click in a page and an iframe
- WHEN every CDP method sent by our sessions is traced
- THEN neither `Runtime.enable` nor `Console.enable` appears and the click events are stored

### Requirement: Recording stores browser and profile mode

The saved recording MUST include the browser id and profile mode, and MUST NOT include cookies or profile contents.

#### Scenario: Saved fields
- GIVEN a session with `chrome` and `copy-of-real`
- WHEN `recording.json` is saved
- THEN it holds browser `chrome` and mode `copy-of-real`

### Requirement: Locked profile at start

If the profile is locked, recording MUST NOT start and MUST report the lock error.

#### Scenario: Locked
- GIVEN the profile lock is held
- WHEN recording starts
- THEN no recording is created and the error is shown

### Requirement: Optional certificate during recording

A recording session MAY be started with a certificate and a list of https origins. When given, the browser MUST present that certificate for requests to those origins only, and MUST NOT present it to other origins. When absent, behavior MUST be identical to a session without this feature. The certificate secrets MUST be obtained from the vault at launch time in memory and MUST NOT be written to the recording, to logs or to any file.

#### Scenario: Certificate applied to origins
- GIVEN a session started with certificate `c1` and origins `https://a.test`
- WHEN the browser launch options are built
- THEN they include the client certificate entry for `https://a.test` and no entry for other origins

#### Scenario: No certificate
- GIVEN a session without a certificate
- WHEN the launch options are built
- THEN they contain no client certificate entry and equal the options produced before this feature

#### Scenario: Several origins
- GIVEN origins `https://a.test` and `https://b.test`
- WHEN the launch options are built
- THEN each origin has its own entry

#### Scenario: Secrets not persisted
- GIVEN a completed recording made with a certificate
- WHEN every file written for the recording is read
- THEN none contains the password or certificate bytes

### Requirement: Certificate preconditions at start

Before launching, the system MUST check that the chosen certificate exists in the vault, the vault and key are usable, the legacy provider is available and the certificate is not expired. A failure MUST abort the start before any browser opens and MUST return a typed, secret-free error naming the certificate label when known: `certificate-missing`, `certificate-expired`, `vault-unreadable`, `key-missing`, `keystore-unavailable`, `legacy-provider-unavailable` or `debug-logging-enabled`.

#### Scenario: Expired blocks recording
- GIVEN an expired certificate
- WHEN a recording is started with it
- THEN the start fails with `certificate-expired`, naming the label, and no browser is launched

#### Scenario: Missing
- GIVEN a certificate id that is not in the vault
- WHEN a recording is started
- THEN the start fails with `certificate-missing` and no browser is launched

#### Scenario: Expiring soon allowed
- GIVEN a certificate expiring in 10 days
- WHEN a recording is started
- THEN the recording starts normally

#### Scenario: Vault unreadable
- GIVEN a vault that fails authentication
- WHEN a recording is started
- THEN the start fails with `vault-unreadable`, the message MAY name the vault folder, and no browser is launched

#### Scenario: Key missing
- GIVEN a keystore without the master key
- WHEN a recording is started
- THEN the start fails with `key-missing` and no browser is launched

#### Scenario: Legacy provider unavailable
- GIVEN the process lacks the legacy provider
- WHEN a recording with a certificate is started
- THEN the start fails with `legacy-provider-unavailable` and no browser is launched

#### Scenario: Debug logging refused
- GIVEN the recording would run in-process (relaunch skipped by guard or flag, or relaunch spawn failed) and `DEBUG` is non-empty
- WHEN a recording with a certificate is started
- THEN the start fails with `debug-logging-enabled` and a secret-free message, and no browser is launched
- AND given `DEBUG` is empty THEN the start proceeds

### Requirement: Recorded assignment on save

When a recording made with a certificate is saved, the recording MUST carry the assignment: the certificate id and the origins entered by the user merged with the origins derived from the recorded events, de-duplicated, with user entries first, capped at 32.

#### Scenario: Merge
- GIVEN user origins `https://a.test` and recorded navigations to `https://b.test`
- WHEN saved
- THEN the assignment origins are `https://a.test`, `https://b.test`

#### Scenario: No certificate
- GIVEN a session without a certificate
- WHEN saved
- THEN the recording has no assignment field

### Requirement: Client certificate request detection

While a recording runs, the system MUST watch every failed request in the recording's browser context (every page and popup, any resource type). A failed request whose error text is exactly `net::ERR_BAD_SSL_CLIENT_AUTH_CERT` or `net::ERR_SSL_CLIENT_AUTH_CERT_NEEDED` and whose URL is https MUST yield the normalized origin of that URL (scheme and host lowercased, default port dropped, path, query and fragment stripped). Failures with any other error text, and failures whose URL is not https or cannot be parsed, MUST be ignored. A detection MUST NOT be recorded as a timeline event and MUST NOT change the offsets, count or content of recorded events. Detection is best effort: sites that do not require a certificate, or that ask for one optionally, produce nothing.

#### Scenario: Certificate needed error on https
- GIVEN a failed request to `https://secure.test/app` with error `net::ERR_SSL_CLIENT_AUTH_CERT_NEEDED`
- WHEN the failure is classified
- THEN the result is the origin `https://secure.test`

#### Scenario: Bad certificate error on https
- GIVEN a failed request to `HTTPS://Secure.test:443/x?y=1#z` with error `net::ERR_BAD_SSL_CLIENT_AUTH_CERT`
- WHEN the failure is classified
- THEN the result is the origin `https://secure.test`

#### Scenario: Non-default port kept
- GIVEN a failed request to `https://secure.test:8443/x` with a certificate error
- WHEN the failure is classified
- THEN the result is the origin `https://secure.test:8443`

#### Scenario: Other error ignored
- GIVEN a failed request to `https://secure.test` with error `net::ERR_CONNECTION_REFUSED`, and another with error `net::ERR_CERT_AUTHORITY_INVALID`
- WHEN each failure is classified
- THEN neither yields an origin

#### Scenario: Http URL ignored
- GIVEN a failed request to `http://plain.test/x` with error `net::ERR_BAD_SSL_CLIENT_AUTH_CERT`
- WHEN the failure is classified
- THEN no origin is yielded

#### Scenario: Unparsable URL ignored
- GIVEN a failed request whose URL is `not a url` with a certificate error
- WHEN the failure is classified
- THEN no origin is yielded and no error is raised

#### Scenario: Popup and subresource covered
- GIVEN a popup page, and a script request on the main page, both failing with a certificate error on `https://secure.test`
- WHEN the recording runs
- THEN each failure is reported to the session, regardless of page or resource type

#### Scenario: Not a timeline event
- GIVEN a recording with three events during which one certificate failure happens
- WHEN the recording is saved
- THEN `events` still has exactly three entries with unchanged offsets

### Requirement: Certificate requests collected and saved

The recording run MUST collect the detected origins in first-seen order, de-duplicated, skipping the origins the launch certificate covers, and keep up to 64 distinct origins (twice the saved limit) so covered ones can still be dropped later. On save, it MUST remove every origin covered by the recording's saved certificate assignment (the assignment origins after the existing merge of user origins with those derived from recorded events) and only then keep at most 32. When at least one origin remains, `recording.json` MUST carry them as the optional field `certificateRequests`; when none remains, the field MUST be omitted so a recording without requests is byte-identical to one saved before this feature. `schemaVersion` MUST stay 2. Requesting origins MUST NOT be merged into the saved assignment automatically. The origins MUST be exposed to the caller exactly as persisted, by the saved-recording view the composition builds from what the last save attempt stored (empty when that attempt failed), and not by the recording the session returns from stop.

#### Scenario: No request
- GIVEN a recording during which no certificate failure happened
- WHEN it is saved
- THEN `recording.json` has no `certificateRequests` field and its bytes equal what the previous version wrote

#### Scenario: One origin
- GIVEN one certificate failure for `https://secure.test` and a session without a certificate
- WHEN the recording is saved
- THEN `certificateRequests` is `["https://secure.test"]` and there is no certificate assignment

#### Scenario: Repeated origin
- GIVEN three certificate failures for `https://secure.test` and one for `https://other.test`, in that order
- WHEN saved
- THEN `certificateRequests` is `["https://secure.test", "https://other.test"]`

#### Scenario: Covered origin removed
- GIVEN a session with certificate `c1` for `https://a.test`, a recorded navigation to `https://b.test`, and certificate failures for `https://a.test`, `https://b.test` and `https://c.test`
- WHEN saved
- THEN the assignment origins are `https://a.test`, `https://b.test` and `certificateRequests` is `["https://c.test"]`

#### Scenario: All covered
- GIVEN a session with certificate `c1` for `https://a.test` and a failure for `https://a.test` only
- WHEN saved
- THEN `certificateRequests` is omitted

#### Scenario: Assignment not extended
- GIVEN a session with certificate `c1` for `https://a.test` and a failure for `https://c.test`
- WHEN saved
- THEN the assignment origins are `https://a.test` only

#### Scenario: Cap
- GIVEN certificate failures for 40 distinct https origins and a session without a certificate
- WHEN saved
- THEN `certificateRequests` holds the first 32 in first-seen order

#### Scenario: Covered origins do not take cap slots
- GIVEN a session with a certificate for 32 origins and certificate failures for those 32 origins followed by 32 other distinct origins
- WHEN saved
- THEN `certificateRequests` holds the 32 other origins in first-seen order

#### Scenario: Saved on interruption
- GIVEN a certificate failure followed by the browser being closed by the user
- WHEN the recording is saved
- THEN `certificateRequests` contains the origin

#### Scenario: Save result exposes the origins
- GIVEN a saved recording whose `certificateRequests` is `["https://c.test"]`
- WHEN the save result is read
- THEN it lists exactly `https://c.test`

### Requirement: Server trust completion for certificate recordings

When a recording session starts with a certificate, the composition MUST run the server trust completion for the session's origins after the certificate preconditions pass and before the browser launches, and MUST apply the resulting default CA list in-process (the default and system stores plus the accepted intermediates) for the duration of the recording. When the recording ends, whether it saved, was discarded, failed to launch or was interrupted, the previous default CA list MUST be restored exactly once. A failed or empty completion MUST NOT prevent the recording from starting and MUST print nothing. A session without a certificate MUST NOT probe, MUST NOT change the CA list, and its launch options MUST equal those produced before this feature. This requirement does not change the saved recording: no completion data is written to `recording.json` or to any other file.

#### Scenario: Applied before launch
- GIVEN a session with certificate `c1` for `https://a.test`, completion accepting one intermediate and a stub launcher
- WHEN the recording starts
- THEN the default CA list holds the default, system and that intermediate before the launcher is called

#### Scenario: Precondition failure skips completion
- GIVEN a session with an expired certificate
- WHEN the recording starts
- THEN the start fails with `certificate-expired`, the completion port is never called and the CA list is unchanged

#### Scenario: Restored when the recording ends
- GIVEN a session with a certificate that applied the extended list
- WHEN the recording is stopped and saved
- THEN the previous default CA list is restored

#### Scenario: Restored on interruption
- GIVEN a certificate recording whose browser is closed by the user
- WHEN the recording is saved
- THEN the previous default CA list is restored

#### Scenario: Restored on discard
- GIVEN a certificate recording that applied the extended list
- WHEN the user discards it
- THEN the previous default CA list is restored

#### Scenario: Restored when launch fails
- GIVEN a certificate recording whose launcher throws
- WHEN the failure is reported
- THEN the previous default CA list is restored

#### Scenario: Completion failure does not block
- GIVEN a completion port that rejects
- WHEN the recording starts
- THEN the browser is launched and the start does not fail

#### Scenario: No certificate
- GIVEN a session without a certificate
- WHEN the recording starts
- THEN the completion port is never called, the CA list is unchanged and the launch options equal those before this feature

#### Scenario: Nothing persisted
- GIVEN a completed recording made with a certificate whose completion accepted an intermediate
- WHEN every file written for the recording is read
- THEN none contains the intermediate's PEM and `recording.json` is otherwise unchanged

### Requirement: Redirect window stays session-wide

For a navigation the page did not start, the time-window redirect rule MUST
count an action on any page since the previous navigation of this page. Only
the page-initiated same-URL rule counts actions on that page alone.

#### Scenario: Action in another tab
- GIVEN page 1 navigated 1.2 s ago and the user clicked in page 2 after that
- WHEN page 1 navigates with no page request
- THEN a `goto` is stored, not a `wait-for-url`

#### Scenario: Quiet session
- GIVEN page 1 navigated 1.2 s ago and no action followed on any page
- WHEN page 1 navigates with no page request
- THEN a `wait-for-url` is stored

### Requirement: Waited URLs carry no path parameters

A recorded `wait-for-url` URL MUST keep, in each path segment, only the text before its first `;`. Everything from that `;` on is dropped, whether or not it has the form `;name=value` (`;jsessionid=...` and the like), because such parameters differ on every session. Trade-off: two addresses that differ only in path parameters count as the same address. Query, fragment, origin and a `goto` URL are untouched.
(Previously: the text named `;name=value` parameters only, while the rule drops anything after `;`.)

#### Scenario: Session id in the path
- GIVEN the page requests `https://idp.test/sso/login;jsessionid=AB12`
- WHEN the navigation is classified
- THEN the stored `wait-for-url` is `https://idp.test/sso/login`

#### Scenario: Semicolon that is not a parameter
- GIVEN the page requests `https://files.test/files/a;b.txt`
- WHEN the navigation is classified
- THEN the stored `wait-for-url` is `https://files.test/files/a`

### Requirement: Pause and resume

The recording MUST support a pause that can be toggled. While paused the run MUST NOT append any event to the timeline and MUST NOT write any new event to the draft, whatever the page does (clicks, typing, scrolls, navigations, opened or closed tabs, hovers). Pause membership is determined at signal receipt time, so asynchronous frame/locator work MUST NOT cause an action received while paused to be recorded after resume. A signal received before pause but applied during it MUST still be recorded, published, and saved; tracking-only pause updates MUST NOT publish or save events. Before completing resume, the browser session MUST drain committed navigation history reads already in flight and the ordered signals they enqueue, so reports stamped during pause remain in that pause's reconciliation. The shared queue/reader drain MUST have one absolute one-second deadline; at expiry resume proceeds while later queued work continues with its receipt-time pause and session-origin context. Such an omitted action MUST still retain its pending navigation-trigger context; actions received after resume remain recordable. A dialog opened after resume by an omitted paused action MUST remain omitted when answered, while answers to dialogs opened by recorded actions remain recordable. The run MUST still track each page's current URL and which pages are open while paused. The recording MUST report whether it is paused so that views can show it. Pausing an already paused run, or resuming a run that is not paused, MUST do nothing. Pause is not available once the recording has ended or while it is restarting. A restart always begins unpaused. The format MUST NOT change: `schemaVersion` stays 2 and no field is added to saved events.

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

When the recording resumes, the run MUST compare, for every page, what the timeline recorded last with the state tracked while paused, and MUST append the events that bring the timeline up to date, once per difference and at the resume instant: a page whose URL changed gets one `goto` to its current URL; a page opened while paused gets one `page-opened` with `url: about:blank` and the correct cause, followed by one `goto` to its current URL when that is not `about:blank`, except that a page opened by a recorded action gets that `goto` only for a later independent URL change, never while it is still at the URL its action produced; a page closed while paused gets one `page-closed`. A transient popup that is already closed at the resume is bound without a `goto` to its last URL, because replay never uses it; a popup still open keeps its `goto`. A page opened by a recorded action MUST retain `cause: action` during reconciliation so replay uses that action's popup; an untriggered user-opened page MUST retain `cause: user` and replay blank. A user-opened page that also closes during pause gets nothing; a transient popup opened by a recorded action MUST be bound with `page-opened` and then closed with `page-closed` so replay does not leave it queued for a later action. A page that did not change gets nothing. Several navigations of one page while paused yield one `goto`, to the last URL, even when history reads finish after the resume request; those reads MUST be drained before capture resumes, subject to one shared absolute one-second queue/reader deadline. If the deadline expires, resume MUST proceed and any reports delivered later MUST retain their receipt-time pause/origin context. The drain MUST repeat queued-signal and navigation-reader passes until queued-signal, reader-registration, and navigation-report revisions are stable or the shared deadline expires. Every CDP history read MUST have a finite total deadline; when it expires, the navigation MUST still be reported with unknown entry identity. A delayed pre-pause signal MUST update only its own page in the recorded baseline and preserve that page's recorded open/closed state, except a pre-pause `page-closed` signal MUST update it to closed, so unrelated paused page changes remain reconcilable. A DOM action while paused MUST remain unrecorded; if its navigation commits after resume, it MUST be recorded as `goto` when replay has no recorded trigger to wait for, even if unrelated recorded actions or native traversals occurred first. A dialog opened after resume by an omitted paused action MUST remain unrecorded when answered. An unrelated Back/Forward MUST NOT consume the pending trigger. A page-initiated same-URL reload caused by a pending paused trigger MUST be replayable; a browser-started reload remains `reload`. When no paused trigger is pending, navigation attributable to a recent recorded action MUST retain `wait-for-url`. A `replace` navigation with an unknown live entry ID MUST update the current replay-history URL without moving its cursor, while an unknown-ID `push` MUST append an entry. Pending resume work MUST be scoped to both active browser and capture identities so a replacement browser can resume independently of a stale drain. While there is no browser (a restart under way or after a failed restart) `pause` and `resume` MUST do nothing, and `durationMs` MUST be 0 once the capture was reset, so `stop()` after a failure past the reset saves an empty recording with duration 0. When the old browser did not close, the capture is not reset: it keeps its events and a duration frozen when the restart began (it never includes the time spent waiting to retry), the run publishes those events, and `stop()` saves them with that duration. The reconciliation events MUST carry offsets that respect "Monotonic offsets".

If reconciliation or history traversal while paused makes a live Back/Forward destination absent from replay-visible history in the same direction, the traversal MUST use destination navigation (`goto`). That destination then becomes a replay-visible entry. Native `go-back`/`go-forward` events MUST be kept when replay-visible history contains the live destination in the same direction.

A paused DOM action or dialog answer's possible-navigation context MUST remain pending across unrelated recorded actions until its navigation is handled or its page closes. Answering a dialog while paused, including a native dialog-close answer, MUST remain unrecorded and mark its page as a pending navigation trigger. Each new paused action MUST re-arm that page's trigger even if an earlier action already caused a navigation during the same pause. A delayed navigation that cannot be represented by the replay-visible history MUST be recorded as destination navigation. A recent recorded action that actually caused a navigation MUST retain its `wait-for-url` attribution, and a browser-started reload MUST remain `reload` even if an older paused trigger is pending.

#### Scenario: Navigation while paused
- GIVEN a page recorded at `https://a.test/` that navigates to `https://a.test/next` and then `https://a.test/final` while paused
- WHEN the recording resumes
- THEN exactly one `goto` to `https://a.test/final` is appended

#### Scenario: Paused trigger commits after resume
- GIVEN a click is received while paused and its navigation commits after resume
- WHEN the commit is recorded before another action on that page
- THEN one `goto` to the committed URL is stored, not a `wait-for-url` without its trigger

#### Scenario: Back enters an omitted history entry
- GIVEN a page at `/a` navigates to `/b` and `/c` while paused and resumes with one `goto /c`
- WHEN the user goes Back to `/b`
- THEN destination navigation to `/b` is recorded instead of a `go-back` that would reach `/a` during replay

#### Scenario: History remains aligned after one navigation
- GIVEN a page at `/a` navigates once to `/b` while paused and resumes
- WHEN the user goes Back to `/a`
- THEN `go-back` is recorded

#### Scenario: Existing history is traversed while paused
- GIVEN a page with recorded history `/a`, `/b`, `/c` goes Back to `/b` while paused and resumes
- WHEN the user goes Forward to `/c`
- THEN destination navigation to `/c` is recorded because the resume `goto /b` changed replay history

#### Scenario: Tab opened while paused
- GIVEN a new page that opens while paused
- WHEN the recording resumes
- THEN one `page-opened` for it is appended

#### Scenario: Tab closed while paused
- GIVEN a recorded page that closes while paused
- WHEN the recording resumes
- THEN one `page-closed` for it is appended

#### Scenario: User-opened and closed while paused
- GIVEN a user-opened page that opens and closes during the pause
- WHEN the recording resumes
- THEN no event is appended for it

#### Scenario: Transient popup from a recorded action
- GIVEN a popup caused by a recorded action opens and closes during the pause
- WHEN the recording resumes
- THEN it is bound with `page-opened` and closed with `page-closed`

#### Scenario: Popup reader joins the resume drain
- GIVEN resume is waiting for a committed navigation history read
- WHEN a queued popup is wired and its navigation read becomes pending
- THEN resume waits for the popup report and its ordered signal before continuing

#### Scenario: Navigation history read times out
- GIVEN a committed navigation's CDP history read never settles
- WHEN the history-read deadline expires
- THEN the navigation is reported with unknown entry identity so resume can finish

#### Scenario: Nothing changed
- GIVEN a pause and a resume with no page activity
- WHEN the recording resumes
- THEN no event is appended

#### Scenario: Dialog answer navigates after resume
- GIVEN a dialog answer is given while paused
- WHEN the resulting navigation commits after resume
- THEN the destination is recorded as `goto`, not `wait-for-url`

#### Scenario: A second paused action rearms navigation context
- GIVEN a page navigates after an earlier paused action
- WHEN another action is received on that page before resume
- THEN the later trigger remains pending for a subsequent navigation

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

A JavaScript dialog that opens while paused MUST still be answerable from the TUI and the page MUST NOT stay blocked. Answering it MUST NOT append any event while paused. The dialog event that would have been recorded is lost, not deferred to the resume. Whether a dialog is recorded is decided when it is answered, not when it opened: a dialog opened while paused and answered after the resume IS recorded when its opening action was recorded before the pause. If an unrecorded action received during the pause opened the dialog, its answer MUST remain unrecorded after resume because replay has no action that would open it.

#### Scenario: Answer while paused
- GIVEN a paused recording and a page that opens a confirm dialog
- WHEN the user answers it
- THEN the dialog is answered in the browser and no dialog event is stored

#### Scenario: No deferred dialog event
- GIVEN a dialog answered while paused
- WHEN the recording resumes
- THEN no dialog event appears in the timeline

#### Scenario: Opened while paused, answered after the resume
- GIVEN a dialog that an action recorded before the pause opened while paused, with no unrecorded paused action on its page, and that is still pending
- WHEN the recording resumes and the user answers it
- THEN the dialog event is stored

#### Scenario: An unrecorded paused action opens a dialog
- GIVEN a paused action that is not stored opens a dialog
- WHEN the recording resumes and the user answers it
- THEN the dialog is answered but no dialog event is stored

### Requirement: Certificate requests while paused

Client certificate requests detected while paused MUST still be collected under "Certificate requests collected and saved", so a pause never hides a site that asked for a certificate.

#### Scenario: Request while paused
- GIVEN a paused recording
- WHEN `https://secure.test` asks for a client certificate
- THEN `certificateRequests` holds `https://secure.test` after the save

### Requirement: Restart the recording

The recording MUST support a restart that discards everything captured and records again with the same setup. A restart MUST: keep the recording's slug, name, start URL, browser, profile mode and `createdAt`; close the running browser first and release the profile copy of that run; open a new browser with the same profile mode, as "Restart respects profile mode" defines (a managed profile keeps its state, a copy-of-real profile is copied again from the real profile and an ephemeral profile starts empty); reuse the already prepared certificate without unlocking the vault again and without asking for the password; reset and publish the timeline, pending dialog, collected certificate requests and their save tracker before awaiting the empty-snapshot save; overwrite the draft with no events or `certificateRequests` before renewal, so the old events are not on disk before a new browser launches after a successful save; restart the elapsed clock at zero; and start unpaused. If the old browser fails to close, restart MUST reject before the capture is replaced: the old events stay, `stop()` saves them and the old plan stays held until the next restart or the end of the run. If the empty-snapshot save fails, the live capture MUST remain reset and restart MUST reject before renewal; the old draft MUST NOT be deleted, and the failure MUST NOT be treated as an empty successful save. Each draft file is replaced atomically, `recording.json` before `script.mjs`, so a failed `recording.json` write leaves the last successfully persisted draft intact, while a failed `script.mjs` write leaves the empty `recording.json` beside the previous `script.mjs`. Renewal MUST NOT silently resolve the original browser choice to another browser: a changed choice MUST release its new plan and fail the restart. A start URL that is empty MUST open a blank page, as the first launch does. The run MUST stay active and the TUI MUST stay on the recording screen. The page ids, the dialog registry and the navigation state are per browser session and MUST NOT carry over. Restart MUST NOT be available once the recording has ended or while a stop or another restart is in progress. The run does not require a pause to restart; the TUI offers the restart key only while the recording is paused or after a failed restart.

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

#### Scenario: Browser choice changes during renewal
- GIVEN a recording started with Chrome and Chrome is unavailable when it restarts
- WHEN renewal resolves the request to bundled Chromium
- THEN the new plan is released and the restart fails without changing the browser choice saved for the recording

#### Scenario: Not available after the end
- GIVEN a recording that has ended
- WHEN a restart is requested
- THEN nothing is relaunched

#### Scenario: Restart while stopping
- GIVEN a stop in progress
- WHEN a restart is requested
- THEN nothing is relaunched

### Requirement: Restart failure state

If closing the old browser fails, restart MUST reject before it resets, saves, renews or launches anything; the run keeps the old browser, a retry closes it again first, and stop or discard close it on the way out. When the new browser cannot start (profile locked, timeout, browser missing, any launch failure) after the empty snapshot was saved, the run MUST report the failure and stay alive in a failed state: the old browser is already closed, and the live timeline and persisted draft stay empty. If the empty-snapshot save itself fails, restart rejects before renewal and the live timeline stays empty; a failed `recording.json` write leaves the persisted draft as the last successful save (which may still contain earlier events), while a failed `script.mjs` write leaves the empty `recording.json` beside the previous `script.mjs`; the failure message MUST make the failed persistence visible. No retry is automatic. The owner can restart again, and each request makes exactly one attempt with no limit and no backoff, or discard the recording. A later success leaves the failed state, clears the message and behaves as a restart. The TUI offers no stop key in the failed state, but `stop()` (Ctrl+C) still saves the empty snapshot as a recording and ends. The profile copy a failed attempt made MUST be released no later than the next restart or the end of the run, and exactly once.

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

Across restarts, the trust the run set up for the certificate (the CA restore of "Server trust completion for certificate recordings") MUST be restored exactly once, when the run ends (stop, browser closed, discard or failure to recover), not at each restart and not twice. Each launch plan, the first and one per restart, MUST be released exactly once: the plan of a run is released when the next restart renews it, and the last plan when the run ends. A restart that fails before renewal (the old browser did not close, or the empty-snapshot save failed) keeps the old plan held until the next restart or the end of the run, because the old browser may still hold that profile. Concurrent final release callers MUST wait for the same cleanup completion; the run MUST publish its closed update only after the final plan cleanup finishes. The prepared certificate MUST stay in memory only for the run and be released with the run. An unrelated recording without a certificate MUST behave as before.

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

### Requirement: Restart reports renewed profile warnings

Renewing a launch plan MUST return its fresh profile warnings with the launch target. After renewal, recording updates MUST publish those warnings so the recording screen replaces warnings for the previous profile copy.

#### Scenario: Fresh profile produces a new warning
- GIVEN a recording whose original profile plan has no warning
- WHEN restart renews the plan and the new profile copy reports `source-running`
- THEN the recording update and screen show the renewed warning

### Requirement: Dialog responses stay with their capture

After awaiting a dialog response, the recording MUST discard it if the run ended or the browser or capture changed. An answer from the previous browser MUST NOT clear or record against a replacement capture's dialog.

#### Scenario: Previous browser response finishes after restart
- GIVEN a dialog response is pending on the old browser while restart attaches a replacement browser
- WHEN the old response completes
- THEN it does not clear or answer a dialog owned by the replacement capture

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

### Requirement: Pause signals use receipt-time identity

Signals received before a pause but processed after it MUST be recorded as pre-pause signals for every page-signal kind and MUST update only the affected page in the reconciliation baseline so unrelated paused changes remain visible. Signals received during a pause MUST stay tracking-only. A native dialog-close answer received while paused MUST remain unrecorded but retain its page as a pending navigation trigger, including when async delivery occurs after resume. Navigation history reads received during pause MUST finish and enqueue their reports before resume completes, unless the shared one-second resume drain deadline expires first; resume then proceeds and a read that finishes later keeps its receipt-time pause and origin context. Delayed signal offsets MUST use the session origin that was in effect at receipt time, accounting for completed pauses after receipt but not active pauses.

### Requirement: Navigation identities and paused triggers stay unambiguous

If a later navigation commit can race a history snapshot, the system MUST associate an entry index and ID only when the snapshot is unambiguous for that commit; otherwise both MUST be `null` and replay MUST use destination navigation for native traversal. A browser-started reload MUST remain `reload` regardless of an unknown or unmapped entry ID. A `wait-for-url` event MUST keep its normalized replay URL, but the history entry MUST retain the actual live page URL. A pending paused-action trigger MUST survive an independent same-URL push/replace, a browser-started reload, and unrelated native Back/Forward; it is consumed only by the navigation that fulfills it or when the page closes.

### Requirement: Restart respects profile mode

Restart MUST use the same selected profile mode without deleting persistent user data: managed profiles retain their state, copied real profiles are copied again, and ephemeral profiles are empty.

#### Scenario: Managed profile persists through restart
- GIVEN a recording using a managed profile with browser state
- WHEN the recording restarts
- THEN the managed profile state is retained and a new browser session opens

### Requirement: Action-opened popup reconciliation preserves its trigger

An action-opened popup reconciled after resume MUST retain `cause: action` and MUST NOT receive a `goto` that replaces the URL produced by the recorded action. A `goto` is added only when reconciliation must reproduce a later independent URL change.

### Requirement: Dialog ordinal and text

A `dialog` event MUST store the `ordinal` of the dialog on its page (1 for the first dialog the page opened in the session, counted when the dialog opens, whether or not its answer is recorded), its `dialogType`, `message` and the prompt `defaultValue`. A dialog answered while paused, or opened by an unrecorded paused action, MUST still use up its ordinal, so a later recorded dialog keeps its own number. A restart MUST start counting again. A recording read without `ordinal` MUST get one from the order of the page's dialog steps, and without `defaultValue` the empty text, without the file being rewritten. An `action` of `null` means no answer; a recording that holds one MUST be written with `schemaVersion` 3 and an `ordinal` that is not a whole number from 1 MUST be refused.

#### Scenario: A paused dialog leaves a gap
- GIVEN a page that opens a confirm while paused and another confirm after the resume
- WHEN the second one is answered
- THEN its event has ordinal 2 and no event has ordinal 1

#### Scenario: Old recording
- GIVEN a recording whose dialog steps have no ordinal
- WHEN it loads
- THEN the page's dialog steps get 1, 2, ... in order

#### Scenario: Bad ordinal
- GIVEN a dialog step with ordinal 0
- WHEN the recording loads
- THEN it is refused naming the field
