# Tasks: cap default Vitest worker concurrency

1. [x] Add a failing repository test for the default Vitest worker cap and verify it fails before the config change.
2. [x] Set the shared Vitest default to four workers and update the repository-quality spec.
3. [x] Run the focused config test, `pnpm quality`, `pnpm test:coverage`, and `pnpm build` without `VITEST_MAX_WORKERS` set.
4. [x] Record the reproduced failures and successful verification in apply-progress notes; archive the change.
