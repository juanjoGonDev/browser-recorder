# Verify report: review2-tui-fixes

Verdict: PASS WITH WARNINGS (0 CRITICAL, 1 WARNING, 1 SUGGESTION)

## Tasks
All ten tasks are checked and match the code (D2-1 to D2-9, N1).
- D2-1: reviewer probe `probe/frames5.ts` at 46 columns keeps `FNMT personal !` for an expiring certificate; at 36 columns the label still shows `FNMT person…`.
- D2-2: probe `probe/frames.ts` and `frames2.ts`: the import form at 40x10 and 80x10 shows every wrapped line of the error, including the 4-line "vault key is gone" message at 80x10 and 80x11.
- D2-3: `probe/frames6.ts` (library `c` picker, 40x10 and 80x10): focused field `Origins` and the whole error are visible. New recording form, short errors (origins, name), 40x10 and 80x10: first and last word of the error present (own probe).
- D2-4 narrow marker tests, D2-5 (workflow pins use `assertSupportedNode`), D2-8 alignment, D2-9 describe names, D2-6 docs, D2-7 (`.github/workflows/ci.yml:166-179`, matrix 22.19.0 and 24.5.0), N1 (`src/environment-setup/domain/minimum-node-version.ts`, error leads with `^22.19.0 || >=24.5.0`; probe `floor.mts` prints it).

## Delta spec scenarios
Wrapped error at 40x10, expiring certificate at 50 columns and new recording error at the minimum size have covering tests that pass in the full suite.

## Warnings
1. WARNING: the "whole error MUST be present" rule of the delta spec (Certificate picker) does not hold for the longest real error of the new recording form. At 40x10 with a certificate chosen, the DEBUG refusal (`src/composition/certificate-messages.ts:95`) needs 6 wrapped rows and the form (`src/tui/render/screens/new-recording-screen.ts:71-78`) shows 5; the last row "start browser-recorder again." is cut and the line before ends at "Unset DEBUG and". At 80x10 it fits. The scenario only pins short errors. Fix: let the error take the rows of the Name label, or shorten the message.

## Mutation evidence
No TUI mutation was run (the three riskiest fixes sit in the other changes). Related: the Node range and OpenSSL gate mutation below touched shared tests.
| Mutation | Result |
| --- | --- |
| `openssl-legacy-provider.ts` `hasOpenSslProviders` always true | RED in 7 tests (this change's docs claim the same gate) |

## Gates (checkout, HEAD 3d2e188)

| Gate | Exit | Counts |
| --- | --- | --- |
| `pnpm quality` | 0 | 366 files passed, 2 skipped; 4190 tests passed, 7 skipped |
| `pnpm test:coverage` | 0 (re-run) | same counts; All files 98.2 stmts / 94.73 branch / 98.37 funcs / 99 lines |
| `pnpm build` | 0 | - |

First `test:coverage` run exited 1 with two timing failures in
`tests/unit/script-generation/script-prelude.test.ts` ("does not wait before a
follow-up step in human mode", "draws the same human delays twice"), caused by
load from concurrent probes. The file passed alone (44/44) and the full
re-run on an idle machine passed. Not counted.

Commits since 57d3517 are Conventional Commits (fix/test/docs/ci/refactor, plus
three plain `Merge branch ...` merge commits). No `Co-Authored-By`, Claude or
Anthropic attribution in any message.

## Suggestions
1. SUGGESTION: the `package` CI check name now carries the Node version; a branch rule requiring the old name must be updated (already noted in tasks.md).

## Post-verify fixes

The D2-3 warning above was fixed after this report was written, in commit
da079a1 (task D2-10, ticked in `tasks.md`).

The PASS WITH WARNINGS verdict above describes the state at verification time;
no warning remains open at archive.
