# Apply progress: cap default Vitest worker concurrency

## Evidence

- The PR CI failure and an unrestricted local pre-push coverage run failed only timing-sensitive browser tests under concurrent load. The local pre-push failures were `generated-script-busy-click`, `generated-script-wheel-compressed`, and `human-input-vanishing-target`.
- Those failures were not consistent when isolated. More importantly, unrestricted execution failed three tests while `VITEST_MAX_WORKERS=4` full runs passed, identifying worker contention as the common cause rather than a product regression.

## Implementation

- Added a repository test first; it failed because `vitest.config.ts` did not set a default `maxWorkers`.
- Set a named four-worker default in the shared Vitest config and added the repository-quality requirement. The configured tests and coverage thresholds are unchanged.

## Verification

- Focused config test: RED (`undefined` instead of `4`), then GREEN.
- `pnpm quality` with `VITEST_MAX_WORKERS` unset: passed, 445 files, 5,288 tests passed (30 skipped).
- `pnpm test:coverage` with `VITEST_MAX_WORKERS` unset: passed; 98.22% statements, 94.30% branches, 98.40% functions, 99.10% lines.
- `pnpm build`: passed.
