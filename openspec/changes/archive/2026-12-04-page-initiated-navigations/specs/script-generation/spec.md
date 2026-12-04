# Delta for script-generation

## ADDED Requirements

### Requirement: Only navigating actions arm the navigation log

A replayed step MUST re-arm the navigation log only when it can start a main-frame navigation. A step that cannot (`scroll` and `hover`) MUST NOT re-arm it, so a `wait-for-url` that follows still sees a navigation committed since the last navigating step. Follow-up steps (`wait-for-url`, `dialog`, `set-input-files`) keep not arming. Every other step kind keeps arming, because it may submit, click through or otherwise navigate.

#### Scenario: Scroll between a click and a late wait-for-url
- GIVEN a click that triggers a page-initiated navigation, a scroll recorded after it, and a `wait-for-url` for that navigation
- WHEN the script is replayed and the navigation commits before the wait starts
- THEN the scroll does not re-arm the log and the wait resolves instead of timing out

#### Scenario: Hover between a click and a late wait-for-url
- GIVEN a click that triggers a page-initiated navigation, a hover recorded after it, and a `wait-for-url` for that navigation
- WHEN the script is replayed and the navigation commits before the wait starts
- THEN the hover does not re-arm the log and the wait resolves instead of timing out

#### Scenario: A click still arms
- GIVEN a navigation committed before a click, followed by a `wait-for-url`
- WHEN the script is replayed
- THEN the click re-arms the log, the earlier navigation does not satisfy the wait, and the step fails naming the step after its timeout
