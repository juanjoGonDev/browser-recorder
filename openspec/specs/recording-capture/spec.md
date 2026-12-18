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
  - A reload or navigation to the same URL: the system MUST record a `wait-for-url` event for that same URL when the user performed an action on that same page since its previous navigation, and MUST record no step otherwise. An action in another tab MUST NOT count, and the action window that attributes a navigation or a new tab to a recent action stays session-wide.
- Not page-initiated (browser-started: typed URL, `goto`, reload from the browser): reload-type navigations MUST be recorded as `reload`; other navigations follow the time-window rule below.
- No page signal (cause not captured, for example a top-frame navigation started inside an out-of-process iframe): the time-window rule below applies unchanged.

Same-document navigations (history push or replace, fragment change) remain classified by time. Back and forward remain `go-back` and `go-forward`. Recordings saved before this change keep their steps unchanged; `schemaVersion` stays 2.

#### Scenario: Reload
- GIVEN the page is at `https://a.test/x`
- WHEN the user reloads it from the browser
- THEN a `reload` event is stored and no `goto` is emitted

#### Scenario: Back and forward
- GIVEN history `/a` then `/b`
- WHEN the user goes back then forward
- THEN events `go-back` then `go-forward` are stored, and no `wait-for-url` duplicates them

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

Every event MUST carry `offsetMs` from session start, measured with a monotonic clock at Node receipt; offsets MUST be non-decreasing.

#### Scenario: Clock jump
- GIVEN the wall clock moves backward during recording
- WHEN events are stored
- THEN offsets remain non-decreasing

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

The system MUST persist `recording.json` on Ctrl+C, browser or last-page close, and shortly after each event (saves are debounced by 250 ms so a typing burst writes once) via atomic write (temp file then rename).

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
