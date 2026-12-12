## ADDED Requirements

### Requirement: Timing-sensitive integration tests

Timing-sensitive integration tests MUST measure the behavior under test from its relevant observable event, rather than charging unrelated startup or navigation time to that behavior. They MUST retain finite, meaningful limits that tolerate bounded CI runner scheduling stalls without skipping tests or weakening their behavioral assertions.

#### Scenario: Prompt block detection

- GIVEN a generated replay receives a blocked document response
- WHEN block detection decides the response is blocked
- THEN the test measures the decision from the navigation response marker
- AND the decision remains within three seconds of that marker

#### Scenario: Busy-page click scheduling

- GIVEN generated clicks are replayed on a page with long main-thread tasks
- WHEN click-step markers are measured across repeated replays
- THEN no marker is early, at most 20% exceed the 100 ms tolerance, and no marker is more than two seconds late

#### Scenario: Slow-renderer history tracking

- GIVEN the browser renderer is throttled 30×
- WHEN the back/forward history-index test performs its four navigations
- THEN the test retains its complete history-index assertion and has a finite 60-second timeout
