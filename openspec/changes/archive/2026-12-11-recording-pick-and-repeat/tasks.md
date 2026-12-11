# Tasks: pick-first-matching and bounded repeat

Delivery: one pull request from `feat/recording-pick-and-repeat` onto
`feat/recording-inputs` (slice 2 of 3). At most 95 changed paths against it.
Strict TDD per task: RED (failing for the right reason) → GREEN →
triangulate → REFACTOR. Commit per work package, Conventional Commits, no AI
attribution, `LEFTHOOK_EXCLUDE=test-coverage`. Merge `feat/recording-inputs`
(and through it `feat/recording-step-editor`) before starting, so the
contract's condition renderer, prelude and progress code are present.

## WP1. Contract (commit: `feat: add pick-first and repeat steps to the step model`)

1. [x] RED/GREEN: `CandidateCheck`, `some` and the limits in `condition.ts`;
   `pick-first` and `repeat` in `recording-event.ts`; `flattenSteps` puts a
   body after its repeat; `needsVersion3` learns both; `armsNavigation` learns
   `pick-first`. Fix every exhaustive switch the compiler names.
2. [x] RED/GREEN: `parse-workflow-steps.ts`: candidate checks (no url, count,
   some or input-is-true), `some`, `pick-first`, `repeat` with every bound,
   the 600000 ms budget, forbidden body kinds, no nested repeat, shared depth
   with `if`; `parse-recording.ts` dispatches them.
3. [x] RED/GREEN: `describe-step` for `pick-first`, `repeat` and `some`.

## WP2. Script and runtime (commit: `feat: generate pick-first and repeat steps`)

4. [x] RED/GREEN: `render-workflow-steps.ts`: candidate checks to probe
   calls, the repeat block with its body and `rt.reach`, the pick-first block
   with mark, scan, plan and perform; `render-input.ts` accepts the picked
   locator; `generate-script.ts` dispatches.
5. [x] RED/GREEN: `scan-prelude.ts`: `probe.scan`, `probe.some`, `rt.pick`
   with polling, the unreadable rule, the truncation warning, the re-check
   and one rescan, `::pick`, `::none` and exit 3.
6. [x] RED/GREEN: `repeat-prelude.ts`: check before each iteration and after
   the last, `::iter`, `::skip` for zero iterations, schedule rewind, paused
   clock while checking, exhaustion fail or continue.

## WP3. Progress and views (commit: `feat: report iterations, picks and not-found outcomes`)

7. [x] RED/GREEN: `parse-progress-line.ts` reads `::iter`, `::pick`, `::none`;
   `replay-progress.ts` resets bodies, counts iterations, keeps picks, sets
   `notFound`, keeps pending on cancel.
8. [x] RED/GREEN: run log `iteration`, `pick`, `notFound`; CLI step and
   failure lines; `exit-code.ts` maps not-found to 3; usage text lists 3.
9. [x] RED/GREEN: TUI replay rows (`repeat 3/12`, `picked 2 of 31`, the
   not-found message); `replay-views.ts` in composition.
10. [x] RED/GREEN: the editor opens recordings with these steps read-only.

## WP4. Proof, cookbook and archive

11. [x] Fixture site `tests/fixtures/site/booking-calendar.html`: month grid,
    previous and next buttons, slot buttons with `data-date`, disabled full
    days, slots rendered 300 ms after paging.
12. [x] Headless integration
    (`tests/integration/script-generation/pick-and-repeat.test.ts`, with the
    recording in `tests/support/booking-recording.ts` and an injected
    `BROWSER_RECORDER_TODAY`): slot this month, paging two months, already
    there (body skipped), exhausted (exit 3), none found with fail and with
    skip, unreadable dates (exit 1), re-render while picking, recorded and
    human timing, cancellation inside the loop.
13. [x] E2E: `tests/e2e/cli-replay.test.ts` exit code 3 on the fixture.
14. [x] `docs/cookbook/book-first-appointment.md`: the goal, the JSON, why a
    group locator and `data-date`, `ifNone` and `ifExhausted`, the CLI and
    hand runs, testing with `BROWSER_RECORDER_TODAY`. README links it and
    documents pick-first, repeat and exit code 3.
15. [x] Gates, self-review, release impact check (no bump inside 0.3.0).
16. [x] Merge the deltas into `openspec/specs/automation-workflows` and
    `openspec/specs/cli`; archive the change.

## File forecast (≈ 59 of 95)

Source (26):

- `src/shared/domain/`: `condition.ts`, `recording-event.ts`, `step-kinds.ts`,
  `describe-step.ts` (M)
- `src/script-library/domain/`: `parse-recording.ts` (M);
  `parse-workflow-steps.ts` (A)
- `src/script-generation/domain/`: `generate-script.ts`, `render-input.ts`,
  the contract's condition renderer and prelude (M);
  `render-workflow-steps.ts`, `scan-prelude.ts`, `repeat-prelude.ts` (A)
- `src/replay/domain/`: `parse-progress-line.ts`, `replay-progress.ts` (M)
- `src/replay-run-log/domain/`: `run-log.ts`, `build-run-log.ts` (M)
- `src/cli/`: `domain/exit-code.ts`, `domain/format-step-line.ts`,
  `domain/format-result.ts`, `domain/usage-text.ts`,
  `application/run-replay-command.ts` (M)
- `src/tui/`: `render/screens/replay-screen.ts`, `application/editor-flow.ts`
  (M)
- `src/composition/replay-views.ts` (M)

Tests (24): 5 new unit files, 15 updated unit files, the fixture page, the
support recording, the integration test and the e2e update.

Docs (9): the archived change (proposal, design, tasks, two spec deltas), two
main specs, the cookbook page and README.md.

## Apply notes

Commits: tasks 1-3 275a664, 4-6 1936e3a, 7-10 7954817, 11-14 3d9183b, 15-16 the closing commit.
Deviations: CLI outcome wording moved to `src/shared/domain/describe-outcome.ts` (shared by the CLI and the TUI, which may not import each other); `replay-step-printer.ts` and `replay-failure-report.ts` split out of `run-replay-command.ts` for the lint caps; `commitlint.test.ts` expectation fixed to match the merged `lefthook.yml`; `MAX_REPEAT_DEPTH` dropped as an unused export.
