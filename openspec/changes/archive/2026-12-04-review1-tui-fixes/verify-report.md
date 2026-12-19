# Verify report: review1-tui-fixes

Verdict: **PASS WITH WARNINGS**. CRITICAL 0, WARNING 2, SUGGESTION 1.

## Tasks (code state against tasks.md)
The code and docs for every item are present in the merged tree. tasks.md is stale.

| Task | Code | Covering test |
| ---- | ---- | ------------- |
| D1 | src/tui/domain/reduce-certificate-assign.ts:71-79 | reduce-certificate-assign.test.ts |
| D2 | reduce-certificates.ts:142-148, reduce-library.ts:76-82 (`cancelMode` clears error) | reduce-certificates.test.ts, reduce-certificate-assign.test.ts |
| D3 | src/tui/render/screens/library-rows.ts `planColumns` (marker-only column below 10 cell names) | tests/unit/tui/narrow-layouts.test.ts (40, 46, 50, 56 columns) |
| D4 | src/tui/render/fit-label.ts, certificates-screen.ts `cells` | narrow-layouts.test.ts "keeps the suffix of a duplicate label visible" |
| D5 | certificate-import-form.ts (leading and trailing blank lines removed) | narrow-layouts.test.ts, error shown at 80x10 |
| D6 | reduce-form.ts:83-92 keeps the chosen id | new-recording-certificate.test.ts |
| D14 | certificate-picker-lines.ts `labelRoom`, `fitLabel` | narrow-layouts.test.ts "keeps the status and the position when the label is long" |
| D12 | assertions on visible content in certificates-screen.test.ts, library-certificate.test.ts | n/a |
| D7 to D11 | README.md and SECURITY.md wording (DEBUG, picker fallback, keys table, password and label claims, input timing) | tests/unit/repository/browser-docs.test.ts for the picker wording; others docs only |
| D13 | no version change in package.json; recorded in proposal.md | decision only |

## WARNING
- W1: openspec/changes/review1-tui-fixes/tasks.md:5,6,7,9,11,12,13,14,15,16 (D3, D4, D5, D14, D7, D8, D9, D10, D11, D13) are still `[ ]` although the commits 5cce0ee, f27d85e and 78fc14b implement them. Tick them, otherwise the change reads as unfinished at archive.
- W2: D13 is not closed: the notes say "owner decision pending". `engines.node` was raised (now `^22.19.0 || >=24.5.0`), `version` stays 0.3.0, and AGENTS.md "Versioning" has no 0.x rule and no BREAKING CHANGE marker exists in history. This is a release-time decision for the owner, not a code defect.

## SUGGESTION
- S1: D5 note admits the new-recording form still overflows on very short terminals (pre-existing); the import forms are fixed at 80x10 only. Acceptable but worth a follow-up.

## Findings re-checked
- D1, D2, D6: fixed in behaviour (reducer tests fail under mutation).
- D3, D4, D14: fixed in rendering, with tests at the exact widths the findings named.
- D5: fixed for the import forms by removing blank lines so the message line always fits in 7 body rows; restoring the blank lines fails two tests.
- D12: width assertions replaced with content assertions. These assertions can fail (mutation D3/D4/D14 turns them red).
- D7 to D11: docs now match the code (verified DEBUG against recording-certificate.ts:93 and legacy-provider-relaunch.ts:12; the SECURITY DEBUG row names the restart-skipped case).
- D10: docs corrected, code unchanged by decision.

## Merge coherence
See the trust report. No contradictions on redaction, loopback proxy, DEBUG or Node versions across README.md, SECURITY.md and CONTRIBUTING.md.

## Mutation checks (scratch worktree, removed afterwards)
- Tab always moves to origins (D1): 1 test fails.
- Reset index to 0 on late list (D6): 1 test fails.
- Always keep the full certificate column (D3): 4 tests fail.
- Do not fit the picker label (D14): 1 test fails.
- Do not fit the list label (D4): 1 test fails.
- Restore the leading blank lines in the import forms (D5): 2 tests fail.

## Gates (HEAD 286cc9f, checkout run)

- `pnpm quality`: exit 0 (typecheck, lint:strict, format:check, deadcode, deps:check, test). 361 test files passed, 2 skipped; 4126 tests passed, 7 skipped.
- `pnpm test:coverage`: exit 0. Same counts; statements 98.16 %.
- `pnpm build`: exit 0.
- No flaky test observed.

## Commits (33aef01..HEAD)

All commits are Conventional Commits in English with no AI attribution or Co-Authored-By trailer (grep for co-authored, claude, generated, anthropic: no matches). SUGGESTION: three merge commits use git default "Merge branch ..." subjects, which are not Conventional Commits; they disappear on squash-merge.

