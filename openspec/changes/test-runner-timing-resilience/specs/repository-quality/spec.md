# Delta for repository-quality

## Requirements

### Requirement: Bounded timing-sensitive integration assertions

Timing-sensitive integration tests MUST measure the behavior under test rather than unrelated navigation time, and MUST use finite, test-specific bounds that account for shared-runner scheduling jitter without removing assertions that detect the targeted regression.

#### Scenario: Block detection after navigation response

- GIVEN a generated replay whose navigation response may contain a block page
- WHEN block detection latency is asserted
- THEN latency is measured from the response marker and remains bounded by three seconds

#### Scenario: Busy click markers

- GIVEN ten replays of a page with long main-thread tasks and thirty click markers
- WHEN marker timing is checked
- THEN at least two thirds are within 100 ms of their recorded offsets, none is early, and no marker is more than six seconds late

#### Scenario: Compressed wheel windows

- GIVEN a loaded page and six generated-script runs for each compressed scroll window
- WHEN wheel delivery and final position are checked
- THEN at least three runs start within 150 ms of their recorded press offsets, at least five runs emit a wheel tick, and every run reaches the exact target position

#### Scenario: CPU-throttled history indexing

- GIVEN the history-index integration scenario throttles the renderer 30× across four navigations
- WHEN it runs
- THEN it has a test-specific 60-second timeout and retains all navigation and index assertions
