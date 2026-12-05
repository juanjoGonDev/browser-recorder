# Apply progress: review4-tui-fixes

All tasks are done (0 to 16). Work ran in two rounds: round 1 (D4-1 to D4-6) and
round 2 (the verify findings W1 to W6 and S1 to S9).

## TDD evidence

RED means the new or changed test run against the parent `src` of the fix.
Round 1 evidence comes from the verify report's RED replay.

### Round 1

| Finding | Commit | RED test | Failure |
| --- | --- | --- | --- |
| D4-3 | 5f6ba3d | `notice-fit.test.ts`, `fit-body.test.ts` restore case, `library-notice-frame.test.ts` | `notice-fit` module missing; `fitBody` gave `[]` instead of `['header','status','row1','row2']`; both long-notice frames lost the list |
| D4-1 | 73f2400 | `certificates-frame.test.ts` | 4 of 5 fail: vault recovery text cut, "No certificates yet." shown after a failed listing |
| D4-2 | e54c4d5 | `replay-failure-priority.test.ts`, `run-log-lines.test.ts` | 5 of 7 fail: failure rows and run folder name lost; `run-log-lines` module missing |
| D4-4, D4-5 | 159512c | `expiring-caution-frame.test.ts`, `file-failure-frame.test.ts` | 10 failures: caution width 101 > 40, `5 days.` missing, old `cannot be read` wording |
| D4-6 | 609d771 | `library-certificate-cell.test.ts`, `fit-label.test.ts` | 15 of 16 fail: missing functions, identical 28-cell cells |

### Round 2

| Finding | Commit | RED test | Failure |
| --- | --- | --- | --- |
| W1 | 25cdc2d | `library-certificate-cell.test.ts` "differ at their end apart at 60/70/80/100/120 columns" | `expected '! JUAN JOSE G… (2) (expired)' not to be '! JUAN JOSE G… (2) (expired)'` |
| W1 | 25cdc2d | `fit-label.test.ts` exact `fitDistinct` cases | cut kept the start of the base and lost its end |
| W2 | fb33894 | `library-notice-error-frame.test.ts` (40, 41, 42, 45 columns at 10 rows; vault error at 50 to 80; empty library at 40x10) | `expected ' Library Name Duration Steps recorded…' to contain 'assign it with c in the Library.'` |
| W2 | fb33894 | `notice-fit.test.ts` "keeps the whole advice even when the rows are fewer than it needs" | `expected 2 to be greater than 2` (rows were cut) |
| W2 | fb33894 | `notice-fit.test.ts` "cuts every origin when only the advice fits" | `expected '! https://site0.example.test, https…' not to contain 'https://'` |
| W6 | fb33894 | `library-rename-error-frame.test.ts` at 80x24 and 40x10 | `expected ' Library Name Created Browser Duratio…' to contain '✖ A recording named "Invoices"'` |
| W4 | 06abaef | `replay-failure-priority.test.ts` run folder beats warnings | mutant `RUN_LOG_RANK = 1`: 1 failure (`Run log:` missing) |
| W4 | 06abaef | `fit-body.test.ts` two highest-rank-first cases | mutant restoring lowest rank first: 2 failures |
| S3 | 06abaef | `fit-body.test.ts` spacer never put back | mutant without the spacer guard: 1 failure |
| S3 | 06abaef | `library-rows.test.ts` `planColumns` | mutant `COMFORTABLE_NAME_WIDTH = 10`: 1 failure |
| W5 | 06abaef | `render-app.test.ts` replay with a run folder | not RED-able: it pins existing behaviour, and it asserts the run folder is in the frame so it is not vacuous |
| W3, S1, S2, S4, S5, S9 | docs and test files | no behaviour change | exact-content assertions replace the bounds; spec blocks carry every scenario |

## Decisions

- W1: `fitDistinct` now cuts the middle of the label before a ` (n)` marker
  (`fitLabel` stays for the Certificates list and the certificate picker). The delta requirement no
  longer promises that every pair of different labels differs: labels that
  differ only in the middle can still collide on a narrow cell.
- W2: `fitNotice` never cuts the advice. When the rows left are fewer than the
  advice needs it returns the advice with no origins and `fitBody` decides what
  gives way: the error is required, the notice outranks the status line, the
  column header and the rows. Limit: the six-row vault error at 40x10 leaves no
  room for the advice (7 body rows), so the error wins; the delta says so.
  The empty Library now goes through `fitBody` (new
  `src/tui/render/screens/library-empty-body.ts`) with an always-wrapped error.
- W2 follow-up: promoting the advice alone made the selected row vanish in far
  more error frames (the probe counted 7,176 against 960 before). The Library
  now ranks the selected row above the column header and the position line, and
  a status line that holds a prompt or an error above the notice, so only a
  frame whose error and advice fill the body loses its row.
- W6: Library rename mode wraps its error below the status line, as the
  Certificates rename does. The status line keeps its normal rank.
- S2: MODIFIED blocks for `Real vault errors fit the minimum size` (a typed path
  quoted by `file-missing` or `file-denied` may be cut; the reason and recovery
  text are always whole) and certificate-vault `Typed import failures` (the path
  shows `~`).
- S6 skipped: wrapping the profile note or shortening the import hint adds rows
  or changes copy, so those lines would drop in frames that show them today
  (clipped with `…`). The verify report calls it cosmetic.
- S7: no change, as agreed.
