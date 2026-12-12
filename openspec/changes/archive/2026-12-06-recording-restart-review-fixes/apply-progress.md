# Apply progress: recording restart review fixes

## Review finding audit

All six findings were checked against the PR diff, current source and behavior tests:

1. **Renewal can silently switch browsers — valid.** The renewed launch plan may resolve to a fallback while recording metadata remains the original choice. Renewal now releases and rejects a plan whose browser/profile choice differs.
2. **Back after paused history changes can replay to the wrong page — valid.** Reconciliation can omit live history entries. Replay-visible history is now tracked separately from live entry indexes, and traversal uses destination navigation when the replay history cannot reach the same destination in the same direction.
3. **Restart completion can erase replacement-capture state — valid.** The reducer cleared events/dialog/crash state on completion even though the new capture can publish it first. Clearing remains at restart start; completion preserves subsequent state.
4. **Failed restart still looks like recording — valid.** The screen now renders `FAILED` instead of `REC`/`PAUSED` when restart failed.
5. **Restart confirmation can hide its answer — valid.** At a one-row banner budget, the screen now uses a concise restart/discard prompt that retains `[y/N]`.
6. **Restart flow test had no prior events — valid test gap.** The test now seeds and verifies a visible event before restart, then checks the reset timeline.

## Test-first evidence and design reconciliation

- Initial focused RED run: five behavior cases failed for the expected findings; 62 passed. The flow-test change was an assertion-strengthening change rather than a new behavior failure.
- After a boolean history-gap implementation passed the initial cases, an added RED case showed it incorrectly converted Back to `goto` when paused Back/Forward returned to aligned history (1 failed, 24 passed in the timeline suite).
- The design was reconciled to use explicit replay-visible entries mapped to live browser history indexes. This preserves native Back/Forward when histories align and uses destination navigation only when replay cannot reach the live destination. The active design and recording-capture delta spec reflect this refinement.
- The first Windows full-suite runs also exposed three existing tests that attempted privileged directory symlinks and failed at setup with `EPERM`. A test-only helper now creates junctions on Windows and directory symlinks elsewhere; those three tests then passed (79/79 across their suites).
- Focused GREEN run after implementation: 69 tests passed across composition renewal, recording timeline, reducer, recording screen and restart flow; rerun after the final history refactor also passed all 69. Timeline suite rerun after the history refinement: 25 tests passed.
- Default-worker full-suite runs exposed two unrelated timing-sensitive integration failures under concurrent load. Both tests passed when run alone; Vitest supports `VITEST_MAX_WORKERS`, so the final gates used four workers rather than changing those performance assertions.
- `VITEST_MAX_WORKERS=4 pnpm quality`: passed, 443 test files (6 skipped), 5,277 tests passed (30 skipped); typecheck, strict lint, format, dead-code and dependency checks also passed.
- `VITEST_MAX_WORKERS=4 pnpm test:coverage`: passed, 443 test files (6 skipped), 5,277 tests passed (30 skipped); coverage: 98.27% statements, 94.37% branches, 98.43% functions, 99.09% lines.
- `pnpm build`, `pnpm format:check`, and `git diff --check` passed.

## Scope decisions

- No recording schema or event-kind changes.
- No changes to the saved browser/profile choice contract; a fallback now fails visibly rather than mutating that contract.
- New tests exercise production behavior; only the flow test change strengthens existing setup/assertions.

## CI follow-up: TLS socket typing

- The pushed revision's Quality job failed under CI's `@typescript-eslint/no-unsafe-class-instance-assignment` at `tests/support/mtls-server.ts:181`: an unchecked assertion treated the base request socket as `TLSSocket`. The mTLS callback now verifies `request.socket instanceof TLSSocket` before reading the peer certificate. The existing integration test still verifies the accepted client common name.
- Focused GREEN: `tests/integration/support/mtls-server.test.ts` (3/3); Windows-style one-worker rerun of the two timing-sensitive wheel suites (3/3); `pnpm lint:strict`, `pnpm typecheck`, `pnpm format:check`, `git diff --check`, and `pnpm build` passed locally.
- That CI run also had three timing assertions fail in the wheel suites on Windows; those files are unchanged from the PR base, and the same suites passed locally with `CI=true` and the single-worker configuration. A fresh full CI run will decide whether they were transient; no files are added beyond the existing 100-file PR limit.
