# Cap default Vitest worker concurrency

## Why

The CodeRabbit follow-up push hook reproduced multiple timing-sensitive browser integration failures when Vitest used its unrestricted default parallelism. Four-worker local runs sometimes passed, but a later full quality run lost key events; four-worker GitHub runs still failed browser timing tests on both Windows and macOS. Use a smaller default locally/Linux and a single worker on the slower CI platforms.

## What changes

- Cap default Vitest concurrency at two workers locally and on Linux CI; use one worker on Windows and macOS CI.
- Keep the full test suite and coverage thresholds unchanged.
- Record the evidence and verification in this change's apply-progress notes.

## Impact

Windows and macOS CI test and coverage runs may take longer, but browser timing tests are less likely to interfere under runner load. Product behavior and published artifacts do not change.
