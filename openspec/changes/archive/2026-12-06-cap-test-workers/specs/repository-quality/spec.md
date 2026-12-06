# Delta for repository-quality

## Requirements

### Requirement: Bounded default test concurrency

The shared Vitest configuration MUST cap the default worker count at four across unit, integration, spike, and end-to-end tests. The full test set and coverage thresholds MUST remain enabled.

#### Scenario: Default coverage run
- GIVEN `VITEST_MAX_WORKERS` is unset
- WHEN `pnpm test:coverage` runs
- THEN Vitest uses no more than four workers and runs the full configured suite with its coverage thresholds
