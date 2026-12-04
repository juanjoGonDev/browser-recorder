# Delta for recording-capture

## MODIFIED Requirements

### Requirement: Navigation fidelity

The "acted since" test of the page-initiated same-URL rule MUST count only actions performed on that same page. An action in another tab MUST NOT make a page's self-reload a `wait-for-url`; with no action on that page since its previous navigation the reload is recorded as no step. The action window that attributes a navigation or a new tab to a recent action stays session-wide.
(Previously: any action in any tab since the page's previous navigation counted.)

#### Scenario: Self-reload after an action in another tab
- GIVEN page1 loaded at 0 s, page2 was opened and the user clicked in page2 at 59.7 s
- WHEN page1 reloads itself at 60 s
- THEN no step is stored for page1's reload

#### Scenario: Self-reload after an action on the same page
- GIVEN the user clicked on page1 after its previous navigation
- WHEN page1 reloads itself
- THEN a `wait-for-url` event for page1's URL is stored
