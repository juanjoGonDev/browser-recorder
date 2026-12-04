# Delta for recording-capture

## MODIFIED Requirements

### Requirement: Navigation fidelity

The system MUST record reload, go-back and go-forward as distinct events and MUST NOT drop navigations to the same URL. A main-frame navigation MUST be classified by who started it:

- Page-initiated: the page requested the navigation in the same tab immediately before it started (link, form submission, script assignment, script reload, redirect chain started by the page). A requested navigation for a new tab, a new window or a download does not count, and a request the page cancelled MUST NOT carry over to a later navigation the user starts.
  - To a different URL: the system MUST record a `wait-for-url` event, however long after the previous navigation or action it commits.
  - A reload or navigation to the same URL: the system MUST record a `wait-for-url` event for that same URL when the user performed an action since that page's previous navigation, and MUST record no step otherwise.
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
