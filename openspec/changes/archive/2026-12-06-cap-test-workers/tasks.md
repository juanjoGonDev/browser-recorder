# Tasks: cap default Vitest worker concurrency

1. [x] Add a failing repository test for the default Vitest worker cap and verify it fails before the config change.
2. [x] Set the shared Vitest default to two workers locally/Linux and one on Windows/macOS CI; update the repository-quality spec.
3. [x] Run the focused config test, `pnpm quality`, `pnpm test:coverage`, and `pnpm build`; verify the Windows CI setting with `CI=true` and `VITEST_MAX_WORKERS` unset.
4. [x] Record the reproduced failures and successful verification in apply-progress notes; archive the change.
