# Verify report: review3-tui-fixes

Verified at HEAD 9f65d0d (`feat/certificate-vault`, PR #22). Strict TDD active.

## Verdict: PASS WITH WARNINGS (0 CRITICAL, 1 WARNING, 3 SUGGESTION)

## Tasks
Tasks 0-3 are checked and present in code and docs.

## Gates (checkout)
- `pnpm quality`: exit 0. 375 test files passed, 2 skipped; 4522 tests passed, 7 skipped.
- `pnpm test:coverage`: exit 0, same counts; all files 98.21 stmts, 94.8 branches, 98.28 funcs, 99.01 lines.
- `pnpm build`: exit 0.
- No timing flake.

## Spec delta check
- MODIFIED `Certificate picker` (tui) and `CI and automation` (repository-quality): headers match the main specs exactly and
  the blocks are full (all scenarios kept; only the intended edits differ: the "longest error" premise, and the package
  matrix with its renamed scenario `Package job matrix`). ADDED requirements are new.
- Every scenario has a covering passing test (`real-vault-errors-at-minimum.test.ts`, `fit-body.test.ts`,
  `certificate-messages.test.ts`, `workflows.test.ts`).

## Findings

### WARNING
- `src/composition/certificate-messages.ts:67` (`legacyProviderMessage`): a 60-character label without a space (the label
  limit is 60 printable characters) still cuts the legacy message at 40x10 on the new recording form, with every focus.
  With focus `url` the frame ends at `lacks. Re-export it with` and `AES-256.` is lost. Labels with spaces up to 59 characters,
  and every other real message, fit. Probe: 5,148 renders (all vault failure kinds, mac/win/linux, home `ana`,
  `juanjogonzalez` and a 23-character name, labels of 13 and 60 characters, relaunch notice, new form x5 focuses x2 certificate
  states, import path/password/label, 40x10 and 80x10): only this case fails. The legacy message cannot occur on the import
  form. Not covered by a test (`real-vault-errors-at-minimum.test.ts` uses a 55-character label with spaces).

### SUGGESTION
- `src/tui/render/fit-body.ts:40`: the tiebreak "the later of two equal ranks goes first" is untested; the mutation
  `a.order - b.order` survives all 762 tui and composition tests.
- `src/composition/certificate-messages.ts:80-89` (`folderOf`): the home prefix match is case-sensitive and needs `/` or `\`
  right after it, so a Windows home written in another case (`c:\users\ana`) or with a trailing separator shows the full path
  (safe, just longer). The normal case `C:\Users\ana\AppData\...` is correctly shown as `~\AppData\Roaming\browser-recorder\certificates`.
- README: the troubleshooting table has no row for the shortened legacy-provider message.

## Checks passed
- D3-1: every real message fits, with the one exception above.
- D3-2: `fitBody` fuzz (20,000 random block sets, heights 0-9): no non-required block is ever partial, every required block is
  kept whole or in its compact form. No orphan label in the rendered `Name` and `Password` frames.
- D3-3: spec delta states the matrix `[22.19.0, 24.5.0]` and the job name; matches `.github/workflows/ci.yml:166`.

## Mutation results (scratch worktree, removed afterwards)
| Mutation | Result |
| --- | --- |
| No `~` shortening of the vault folder | killed (16 tests) |
| Relaunch notice appended instead of replacing | killed (9 tests) |
| No compact form of the focused label | killed (13 tests) |
| Drop earlier block first among equal ranks | SURVIVED (suggestion) |

## Commits since 5ec8c9c
Conventional Commits and no AI attribution. The two `Merge branch ...` commits are not Conventional (git default).

## Post-verify fixes
Added at archive time. The findings above describe the state at verification time; every one was fixed afterwards.
- WARNING about the 60-character label in the legacy-provider message: fixed in a929ddd (over-long label cut, Windows home folder matched by case).
- Suggestion on the surviving equal-rank mutation of `fitBody`: pinned by a test in 5a44e7a.
- Suggestion on exit-code and legacy-provider message documentation: aligned in dbfd78a.
- Tasks V3-4 to V3-7 are ticked in `tasks.md`.
