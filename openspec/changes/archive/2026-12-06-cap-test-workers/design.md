# Design: cap default Vitest worker concurrency

## Frozen contracts

- Product code and the recording schema are unchanged.
- All tests and coverage thresholds continue to run; only the default worker cap changes.

## Decisions

1. Set `maxWorkers` in the shared config so local commands and hooks use two workers, Linux CI uses two, and Windows/macOS CI use one. A workflow-only setting would leave local hooks exposed to unrestricted concurrency.
2. Four-worker local runs passed full coverage but later lost key events in a full quality run; a four-worker GitHub run also failed browser timing tests on Windows and macOS. Reduce local concurrency and serialize those CI runners rather than expanding test tolerances or changing product timing code.
3. Keep the existing Vitest environment override available for explicit local experiments.
4. Add a repository test that reads the Vitest configuration and guards both local/Linux and slower-CI worker counts.
