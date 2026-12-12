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
- Final `pnpm quality`: passed — 445 test files passed, 6 skipped; 5,320 tests passed, 30 skipped.
- Final `pnpm test:coverage`: passed — 98.17% statements, 94.24% branches, 98.38% functions, 99.06% lines.
- Final `pnpm build`: passed. Formatting, strict lint, dead-code, dependency checks and typecheck passed in `pnpm quality`.

## CodeRabbit review 2026-12-06 17:05 UTC

- The latest review visible on PR #24 is `6211999814` (head `ae64ebbb0189fe588e048f3c9ddfd6c1f68438a0`, 99 files). A fresh GitHub check at 18:59 UTC found no later review or comment.
- Verified and fixed its actionable findings: stable CDP entry IDs and safe traversal fallback; forced same-URL `goto` cursor preservation; silent same-URL `pushState` tracking; paused dialog-answer and repeated-click attribution; resume controls for pending prompts/non-prompt dialogs; renewed certificate caution; warning compaction during restart.
- The macOS scroll burst failure at `DEBOUNCE_MS = 150` reported two events for one gesture once; rerunning the same unmodified head (`47675074874`, macOS job `146192669043`) passed. The quiet window and one-scroll assertion remain unchanged; the tentative 250 ms edit was reverted as unnecessary.
- RED was observed for the review regressions in the pre-implementation batch. GREEN: `pnpm typecheck`; focused recording/composition/TUI unit tests and browser navigation/scroll integration tests; `git diff --check`.
- The PR head had 99 changed paths. This patch adds one review path by changing `navigation-tracker.ts`; after restoring the archived OpenSpec change, the final count is exactly 100, within CodeRabbit's cap.
- Final full gates passed: `pnpm quality`, `pnpm test:coverage`, and `pnpm build`. The same-head macOS CI rerun passed; the tentative debounce change remains reverted.

## CodeRabbit review 2026-12-06 19:37 UTC

- Audited review `6212741518` against source, tests and canonical specs. Spawned three read-only agents in separate audit worktrees for navigation/history, queued capture/popup behavior, and restart persistence/TUI layout. All nine actionable findings were independently confirmed; no changes were made in those worktrees.
- RED reproduced the stale duplicate entry-ID mapping, pending-trigger masking/consumption, queued action recorded after resume, action-popup cause loss, and confirmation overflow. Added a seeded no-change resume assertion and pinned failed-save disk behavior.
- Fixed trigger retention across unrelated Back/Forward and recent actions, replayable page-initiated same-URL reloads, receipt-time pause membership across completed pauses, action-popup cause through its first navigation, unique replay ID rebinding, and confirmation warning budgeting. A failed reset save now reports that persistence failed; the live capture resets and renewal does not run. A failed `recording.json` write leaves the last successful disk draft intact, while a failed `script.mjs` write leaves the empty `recording.json` beside the previous `script.mjs`.
- Current focused verification: 7 test files, 138 tests passed; typecheck passed. Final `pnpm quality` passed (445 files passed, 6 skipped; 5,327 tests passed, 30 skipped); `pnpm test:coverage` passed on rerun (98.15% statements, 94.20% branches, 98.38% functions, 99.03% lines); `pnpm build` passed. One coverage attempt hit an unrelated timing-sensitive integration assertion in `human-input-leftover-failure.test.ts`; its isolated rerun and the full coverage rerun both passed, so no unrelated behavior or tolerance was changed.
- On the pre-fix PR head `aca50f25`, GitHub CI, quality, package, release validation, CodeQL and PR-title workflows were green, including Windows, Linux and macOS test jobs. The pushed review-fix head will trigger fresh CI.
- The pre-fix PR had exactly 100 changed paths against its stacked base. This patch changes existing PR paths only; restoring this change to its archived OpenSpec path preserves the 100-path ceiling.
- To preserve that cap, kept the native-traversal predicate in the already-changed `session-timeline.ts` instead of modifying baseline-only `classify-navigation.ts`. The focused timeline suites (65 tests) and typecheck passed after this adjustment.
- Push these verified fixes without force, then request one `@coderabbitai full review`; the account-wide one-hour cooldown from the 19:37 UTC review has elapsed.
- Respect the owner's CodeRabbit cap: a full review consumes one account review per hour across repositories, and a PR with more than 100 changed files is not reviewable. Restore this change to its archived OpenSpec path and verify the final PR remains at or below 100 changed paths before pushing/requesting review.

## CodeRabbit review 2026-12-06 23:54 UTC

- Audited review `6214007713` against the current source, tests and canonical specs. Delayed navigation reads could report pause-time URLs after resume; this also exposed a race when a second page reader registered during the drain. Other findings covered independent paused-page baselines, transient action-opened popups, dialog causality, pause keys with dialogs, crash guidance, reload classification and restart-failure row allocation.
- RED reproduced the resume-drain race and the outdated TUI key expectations. GREEN: the drain waits for all live readers and repeats when reader registration changes; pause reconciliation preserves unrelated pages, transient action popups bind then close, and post-resume dialog answers are omitted only when their triggering action was unrecorded.
- Updated README, canonical and archived specs, and the PR description. No schema or event-kind change.
- `pnpm quality` passed: 445 files passed, 6 skipped; 5,352 tests passed, 30 skipped. `pnpm test:coverage` passed: 98.05% statements, 93.82% branches, 98.36% functions, 98.96% lines. `pnpm build` passed. The unrelated `human-input-leftover-failure.test.ts` failed once in an earlier full run, passed isolated and in the final full quality/coverage runs; no timing tolerance changed.
- The pre-fix GitHub CI failure was Windows busy-click outlier count (11 against the existing ceiling); the same test passed locally on Windows. The threshold remains unchanged; a fresh CI run after push is still required.
- GitHub currently reports exactly 100 changed paths. All local edits are confined to those existing paths; incidental edits to files outside the PR diff were reverted. Keep the cap at 100 through push and review.

## Additional independent-audit follow-up (2026-12-07)

- Independent capture/navigation, dialog/TUI and spec audits found two more real drain risks: a popup reader can register after the navigation-reader pass, and a CDP history read can remain pending forever. A separate TUI audit found a long failure can be cut while warning rows remain.
- RED reproduced popup wiring completing with a pending popup history read, a never-settling history read timing out the regression test, and a fitting restart failure losing its final line beside warnings.
- GREEN: resume repeats queue/reader passes until queued signals, reader registration, and report starts stabilize; history reads have a monotonic 1 s total deadline and fall back to unknown entry identity; warning allocation reserves the wrapped failure's actual row count.
- Focused TUI, Patchright-session/navigation and navigation-history suites passed. Canonical and archived specs plus README now state the corrected contracts.
- PR file cap remains exactly 100; every working-tree edit is to an existing path already in PR #24, with no added paths. Full quality, coverage and build still required before push; after push, verify fresh CI and request at most one CodeRabbit review.

## Final audit and verification (2026-12-07)

- A read-only TUI audit found short restart errors could hide three warnings when only two needed hiding at 40x10. RED confirmed the failure (`3 warnings hidden`); row budgeting now accounts for the one-row message without its optional prefix. GREEN: the test requires `2 warnings hidden`; the long fitting-error sentinel regression still passes.
- A read-only OpenSpec audit found the generic same-URL page-navigation rule did not distinguish recorded actions from actions received while paused. The canonical spec now scopes `wait-for-url` to recorded actions and defers paused actions to resume reconciliation (`goto` when replay lacks a trigger); README and tests already matched this behavior.
- Three independent read-only worktrees re-audited navigation drain/CDP timeout, TUI failure layout, and popup/navigation documentation at `7be2593`; no concrete findings remain. All three clean worktrees and their audit branches were removed.
- Local checks on the final code passed: `pnpm quality` (445 files passed, 6 skipped; 5,356 tests passed, 30 skipped), `pnpm test:coverage` (98.05% statements, 93.79% branches, 98.37% functions, 98.97% lines), and `pnpm build`. The Windows busy-click integration test passed locally; no timing threshold changed. Commit hooks passed Prettier, strict lint, typecheck, build and commitlint.
- All edits stay in paths already included in PR #24; GitHub reports exactly 100 changed paths. PR description update, fresh post-push CI and a single CodeRabbit review request (only if it did not auto-review) remain.

## CodeRabbit review 6215261394 follow-up (2026-12-08)

- Audited the full review on `b082d1e` (100 selected files, 13 actionable findings). All 13 apply: delayed dialogs from omitted paused actions, late pre-pause event publication, pause-close baseline, bounded resume drains, resume operation identity, unknown-ID history replacement, stale TUI resume clock, banner truncation, and four stale-doc findings. Related archived R3 task/spec/verification wording was reconciled too.
- Updated the proposal/task/design and canonical/archived contracts before implementation. The shared resume-drain contract is one absolute 1-second deadline for queued signals and navigation readers; late reports remain queued and retain receipt-time timestamps/origin. Stop/discard do not await the drain.
- Used three isolated worktrees: capture/pause, drain/session/history, and TUI. Strict TDD RED/GREEN in each; all changes stayed within existing PR paths. Commits: `afce5a0`, `820550b`, `9cb14f8`; merged to the PR branch without rebasing. No schema or event-kind change.
- Root focused suites passed: 204 tests. Full `pnpm quality` passed (445 files, 5,369 passed, 30 skipped); `pnpm test:coverage` passed (98.06% statements, 93.82% branches, 98.37% functions, 98.99% lines); `pnpm build` passed. A frozen pnpm install restored the worktree dependency state; deadcode/Knip passed after that install.
- Local and remote PR file counts are exactly 100; no new changed paths. CI for the new head, push, a bounded CI observer, and the next full CodeRabbit review remain.
