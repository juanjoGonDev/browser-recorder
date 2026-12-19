# Delta for recording-capture

## ADDED Requirements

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

A recorded `wait-for-url` URL MUST NOT contain `;name=value` path parameters
(such as `;jsessionid=...`), because they differ on every session. Query,
fragment, origin and a `goto` URL are untouched.

#### Scenario: Session id in the path
- GIVEN the page requests `https://idp.test/sso/login;jsessionid=AB12`
- WHEN the navigation is classified
- THEN the stored `wait-for-url` is `https://idp.test/sso/login`
