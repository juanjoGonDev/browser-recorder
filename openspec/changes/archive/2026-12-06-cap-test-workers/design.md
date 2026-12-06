# Design: cap default Vitest worker concurrency

## Frozen contracts

- Product code and the recording schema are unchanged.
- All tests and coverage thresholds continue to run; only the default worker cap changes.

## Decisions

1. Set the default Vitest `maxWorkers` to four in the shared config so local commands, hooks, and CI use the same limit. A workflow-only setting would leave local hooks exposed to the same failures.
2. Use four workers: unrestricted `pnpm test:coverage` reproduced three browser-timing failures, while four-worker full `pnpm quality` and coverage runs passed. Keep the existing Vitest environment override available for explicit local experiments.
3. Add a repository test that reads the Vitest configuration and guards the default cap.
