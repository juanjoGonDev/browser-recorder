# Apply progress: recording restart review follow-ups

## Review findings

- Verified the new CodeRabbit findings against the current source, tests, and frozen recording contracts. Applied the actionable edge-case fixes; no recording schema or event-kind change was needed.
- The latest CI run passed quality, package, and Linux jobs. Windows and macOS failed only timing-sensitive generated-script integration tests in files outside this PR's diff; re-run those tests in isolation before deciding whether a test adjustment is warranted.

## Implementation

- Added behavior-first regressions for replay history, paused navigation triggers, queued writes and cleanup, reset publication, stable dialog identity, and constrained recording-screen rows.
- Updated replay history, pause tracking, serialization/cleanup, restart publication, dialog projection, and TUI layout. Reconciled canonical specs and the prior archived design/spec.
- `pnpm quality` first exposed an unused `PauseState` re-export created by splitting `session-timeline.ts`; removed the unnecessary export before the final passing run.

## Verification

- Focused suite: 9 files, 143 tests passed.
- `pnpm quality` (`VITEST_MAX_WORKERS=4`): passed, including typecheck, lint, formatting, dead-code, dependency checks, and all 5,287 tests (30 skipped).
- `pnpm test:coverage` (`VITEST_MAX_WORKERS=4`): passed; 98.22% statements, 94.30% branches, 98.40% functions, 99.10% lines.
- `pnpm build`: passed.
- Re-ran the three CI failures individually on Windows: `generated-script-busy-click.test.ts`, `generated-script-wheel-compressed.test.ts`, and `human-input-recorded-typing.test.ts` all passed. All three also passed during the full local quality/coverage suites. The failed CI run's quality, Linux, and package jobs passed; only Windows/macOS timing-sensitive assertions failed, in tests outside this PR's diff. Evidence points to runner-load timing flakiness, so no unrelated behavior or tolerance changes were made.
