# Verify report: review2-trust-fixes

Verdict: PASS (0 CRITICAL, 0 WARNING, 2 SUGGESTION)

## Tasks
All five tasks are checked and match the code.

| Task | Evidence |
| --- | --- |
| A2-2 stale master key | `src/certificate-vault/application/vault-store.ts:62-72` trusts the cached key only while a vault file exists. Reviewer probe `probe/stale-key.mts`: a key is stored again after re-import and a new store reads the certificate after a restart. |
| A2-4 session-wide redirect window | `src/recording-capture/domain/classify-navigation.ts:72-77` (`isRedirect`) uses `lastActionAtMs`; page-only rule is separate (`hasActedSince`). Probe `probe/redirect.mts` gives `goto`. |
| A2-5 path parameters (recording side) | `;name=value` stripped from `wait-for-url`; covered by classify-navigation tests. Replay-side strip and A2-1 are out of scope as instructed. |
| Gate | See below. |

## Delta spec scenarios
- Reset while the app runs: both scenarios have covering tests in `tests/unit/certificate-vault/vault-store.test.ts` (new key stored when folder and key are gone; existing key reused when only the file is deleted). Pass.
- Redirect window (action in another tab, quiet session) and path parameters: covered in `tests/unit/recording-capture/classify-navigation.test.ts`. Pass.

## Mutation evidence (scratch worktree, removed afterwards)
| Mutation | Result |
| --- | --- |
| `vault-store.ts` forWrite: `if (isStored && cached !== null)` -> `if (cached !== null)` | RED: "creates and stores a new key when the folder and its key are both gone" fails |
| `classify-navigation.ts` isRedirect uses `lastPageActionAtMs` | RED: "is not a redirect when the action since the previous navigation was in another tab" fails |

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
1. SUGGESTION: the three main specs for these deltas are not yet updated (expected before archive). The delta "Reset while the app runs" is ADDED and has no header clash.
2. SUGGESTION: A2-5 stays partial by design (replay-side strip, optional-hop model); keep the follow-up in `proposal.md` tracked.
