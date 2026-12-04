# Delta for browser-selection

## MODIFIED Requirements

### Requirement: Always-available bundled option

The detected list MUST always include `bundled` and MUST list it first, followed by the detected installed browsers in catalogue table order.
(Previously: the list MUST list `bundled` last)

#### Scenario: Nothing installed
- GIVEN no catalogued browser exists on disk
- WHEN detection runs
- THEN the list is exactly `[bundled]`

#### Scenario: Bundled listed first
- GIVEN Brave and Chrome are installed
- WHEN detection runs
- THEN the list is exactly `[bundled, brave, chrome]`

#### Scenario: Installed browsers keep table order
- GIVEN Chrome and Brave are installed and the catalogue table lists Brave before Chrome
- WHEN detection runs
- THEN `bundled` is first and `brave` precedes `chrome`
