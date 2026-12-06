# Cap default Vitest worker concurrency

## Why

The CodeRabbit follow-up push hook reproduced multiple timing-sensitive browser integration failures when Vitest used its unrestricted default parallelism. The same tests pass with a four-worker limit, including in the full local quality and coverage runs.

## What changes

- Cap default Vitest concurrency at four workers for unit, integration, spike, and end-to-end projects.
- Keep the full test suite and coverage thresholds unchanged.
- Record the evidence and verification in this change's apply-progress notes.

## Impact

Default test and coverage runs may take longer, but browser timing tests are less likely to starve under load. Product behavior and published artifacts do not change.
