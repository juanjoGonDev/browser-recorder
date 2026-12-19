# Verify report: review1-trust-fixes

Verdict: **PASS WITH WARNINGS**. CRITICAL 0, WARNING 1, SUGGESTION 2.

## Tasks
All eight tasks are checked and match the code.

| Task | Code | Covering test |
| ---- | ---- | ------------- |
| 2 (A1) | SECURITY.md "No service of its own" bullet, loopback proxy limit, README shared-machines note | tests/unit/repository/security-network-docs.test.ts |
| 3 (A5) | README and SECURITY.md proxy-variable notes | same file |
| 4 (A2) | src/environment-setup/domain/assert-supported-node.ts:1-42, minimum-node-version.ts, package.json:33 `^22.19.0 || >=24.5.0`, README.md:18, CONTRIBUTING.md:9 | tests/unit/environment-setup/assert-supported-node.test.ts (23.x and 24.0-24.4 rejected, 24.5, 22.19 and 100.0 accepted) |
| 5 (A3) | src/shared/domain/describe-step.ts:19-27 uses `reduceUrl` | tests/unit/shared/describe-step.test.ts |
| 6 (A4) | classify-navigation.ts (`lastPageActionAtMs`), session-timeline.ts (per-page `lastActionAtMs`) | classify-navigation.test.ts, session-timeline.test.ts |
| 7 (A6) | real-keystore tautology deleted; intent moved to workflows.test.ts; hand-off shape uses `expectTypeOf` | tests/unit/repository/workflows.test.ts, client-certificate.test.ts |

## Findings re-checked
- A1: fixed in docs. The text no longer claims "no port"; the proxy limit is in SECURITY.md and README. The test is a regex check on the docs, which is the right level for a docs fix.
- A2: fixed in code, `engines`, README, CONTRIBUTING and tests. Runtime check and `engines` agree on every major (22.x from 22.19.0, 23 refused, 24.x from 24.5.0, 25+ accepted). CI pins (ci.yml:187, publish-npm.workflow.yml:150) are 22.19.0.
- A3, A4: fixed in behaviour.
- A5: documented only, which the finding named as the minimum. The code still ignores HTTPS_PROXY; that is an accepted limitation, not a defect of this change.
- A6: fixed. The environment-dependent test was removed rather than rewritten; the new workflow assertion is real.

## WARNING
- W1: the only user-visible error for an unsupported Node begins "needs Node.js 22.19.0 or newer; found 24.1.2." (assert-supported-node.ts:38). The second sentence corrects it, and composition tests match the first sentence, but README.md:18 and CONTRIBUTING.md:9 still lead with "22.19 or newer". Accurate with their parentheses, yet easy to misread. Not blocking.

## SUGGESTION
- S1: `MINIMUM_NODE_24` is the only name for the 24.x floor; fine, but `MINIMUM_NODE` now means "22.x floor". A rename would help readers.
- S2: A5 remains an open limitation (no proxy support); track it as a follow-up if it matters.

## Merge coherence
- SECURITY.md line 127 (DEBUG row), README.md:364 (troubleshooting) and the TUI change agree: the TUI clears DEBUG and DEBUG_FILE on restart; refusal only applies when that restart did not happen.
- The loopback proxy appears consistently in SECURITY.md (limit plus "service of its own" bullet), the README note and the threat matrix. No statement of "listens on no port" remains.
- Node versions: package.json, runtime check, README, CONTRIBUTING and CI agree.

## Mutation checks (scratch worktree, removed afterwards)
- Accept every major >= 22 in `isSupported`: 3 tests fail (23.0.0, 23.11.1, message names both floors).
- Session-wide "acted since" in `hasActedSince`: 4 tests fail.

## Gates (HEAD 286cc9f, checkout run)

- `pnpm quality`: exit 0 (typecheck, lint:strict, format:check, deadcode, deps:check, test). 361 test files passed, 2 skipped; 4126 tests passed, 7 skipped.
- `pnpm test:coverage`: exit 0. Same counts; statements 98.16 %.
- `pnpm build`: exit 0.
- No flaky test observed.

## Commits (33aef01..HEAD)

All commits are Conventional Commits in English with no AI attribution or Co-Authored-By trailer (grep for co-authored, claude, generated, anthropic: no matches). SUGGESTION: three merge commits use git default "Merge branch ..." subjects, which are not Conventional Commits; they disappear on squash-merge.

