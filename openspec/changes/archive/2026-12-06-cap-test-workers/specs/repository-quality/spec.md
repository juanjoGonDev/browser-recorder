# Delta for repository-quality

## Requirements

### Requirement: Bounded default test concurrency

The shared Vitest configuration MUST cap the default worker count at two across unit, integration, spike, and end-to-end tests. Windows and macOS CI MUST use one worker to avoid timing interference between real-browser tests. The full test set and coverage thresholds MUST remain enabled.

#### Scenario: Windows and macOS CI coverage run
- GIVEN `CI=true`, the platform is Windows or macOS, and `VITEST_MAX_WORKERS` is unset
- WHEN `pnpm test:coverage` runs
- THEN Vitest uses one worker and runs the full configured suite with its coverage thresholds

#### Scenario: Other default coverage runs
- GIVEN `CI` is unset or the platform is Linux CI
- WHEN `pnpm test:coverage` runs without `VITEST_MAX_WORKERS`
- THEN Vitest uses no more than two workers and runs the full configured suite with its coverage thresholds
