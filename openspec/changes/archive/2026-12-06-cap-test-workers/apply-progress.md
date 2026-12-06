# Apply progress: cap default Vitest worker concurrency

## Evidence

- Four-worker GitHub run `47664682125` passed quality, package, Linux, release validation, PR title and CodeQL. Windows failed timing-sensitive busy-click, busy-wheel and compressed-wheel assertions; macOS failed busy-click. Four workers still caused cross-test browser contention.
- The tests and their tolerances are unchanged; worker limits are local/Linux 2 and Windows/macOS CI 1.

## Implementation

- The repository config test was written first and failed against the previous 4-worker default and slower-CI behavior.
- `vitest.config.ts` now selects the bounded default; `openspec/specs/repository-quality/spec.md` records the limit.

## Verification

- Focused config test passed with the default and simulated non-Linux CI.
- `pnpm quality`: passed — 445 test files passed, 6 skipped; 5,306 tests passed, 30 skipped.
- `CI=true pnpm test:coverage` with `VITEST_MAX_WORKERS` unset: passed using the Windows one-worker config. Coverage: 98.20% statements, 94.32% branches, 98.40% functions, 99.11% lines.
- `pnpm build`: passed.
