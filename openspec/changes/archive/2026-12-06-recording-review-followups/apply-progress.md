# Apply progress: recording review follow-ups

## Review and CI evidence

- Verified the latest CodeRabbit review on PR #24 against the source, tests and active specs. Findings were valid for replay-history replacement/branch tracking, paused navigation attribution, action-opened page history, renewed warnings, stale dialog responses and constrained TUI notices. No event/schema change was needed.
- CI run `47664682125` passed quality, package, Linux, release validation, PR title and CodeQL. Windows failed three timing assertions (busy click, busy wheel, compressed wheel); macOS failed the busy-click outlier assertion. These tests are outside the feature diff. Four workers caused contention; assertions and tolerances remain unchanged.
- The review head had 99 changed paths. This follow-up edits existing PR paths only; keep the final diff at or below CodeRabbit's 100-file limit.

## Implementation

- `wait-for-url` preserves the replay cursor when it replaces the current entry; explicit `goto` still appends. Paused branch changes invalidate mappings by live index even when the final URL is unchanged, and resume records a replacement destination when required. Aligned Back/Forward, browser reloads and recent recorded-action attribution remain native.
- Action-opened pages map their first live entry; user-opened pages still replay blank. Paused action triggers survive unrelated actions until navigation or page close.
- Renewal returns target plus warnings; updates carry fresh warnings to the TUI. Dialog answers are ignored after outcome, browser or capture identity changes.
- Crash guidance is state-specific in full and compact forms. Confirmation/failure takes priority; excess warnings compact only when needed to preserve the failure row at 40x10.
- Vitest defaults to two workers; Windows/macOS CI uses one. No timing tolerance or test was weakened.

## Verification

- RED was observed for renewed-warning propagation, stale dialog response, compact crash guidance and failure-row visibility. Focused capture/composition/TUI/config tests passed: 10 files, 225 tests.
- `pnpm quality`: passed — 445 test files passed, 6 skipped; 5,306 tests passed, 30 skipped.
- `CI=true pnpm test:coverage` with `VITEST_MAX_WORKERS` unset: passed using the Windows one-worker config. Coverage: 98.20% statements, 94.32% branches, 98.40% functions, 99.11% lines.
- `pnpm build`: passed. `pnpm format` and `pnpm format:check` passed.
