# Verify report: review2-runlog-fixes

Verdict: PASS WITH WARNINGS (0 CRITICAL, 2 WARNING, 2 SUGGESTION)

## Tasks
All eleven tasks are checked and match the code, with the privacy gap below.

## Original findings re-run
| Finding | Result |
| --- | --- |
| C2-1 | Reviewer `probe2.ts`: `callback [redacted]/cb` and `[redacted]://site.test/cb`; no query, fragment or credentials. Fixed for the reported inputs. |
| C2-2 | `probe3.ts`: `recordRun` resolves with `{ warning: null }` for a lone surrogate, 10 folders kept. Fixed. |
| C2-4 | `probe.ts`: `https://shop.test/search/[redacted]` for `C++%20tutorial`, `café & bar`, `john doe@x.com`. Fixed. |
| C2-5 | `https://[redacted].example.test/inbox` for host label `mail`. Fixed. |
| C2-7 | `src/composition/legacy-provider-relaunch.ts:13-17` uses `toUpperCase`. Fixed. |
| C2-6 | `src/shared/domain/openssl-legacy-provider.ts` gates the TUI relaunch, inspector and certificate replay (`replay-runner.ts spawnArguments`). Fixed. |
| C2-3 | `src/composition/run-tui-app.ts:76-93` routes SIGINT/SIGTERM/crash through `exitAfterSaving`; `create-app-services.ts:210-221` cancels the replay; `run-log-wiring.ts:107-110` awaits the log inside `cancel`. Test coverage present (`exit-after-saving.test.ts`, `run-tui-app.test.ts`). |
| C2-9 | Real probe (scratchpad `vprobe/cancel.ts`): a child and a grandchild that both ignore SIGTERM, grace 300 ms plus force 500 ms: `cancel` resolved after 809 ms with outcome `cancelled`. |
| C2-8 | Keystore guard self-test and runtime guard present (commit 170c600); suite green. |

## Adversarial privacy probe (C2-1, C2-5)
Scratchpad `vprobe/adv.ts` and `adv2.ts` push each typed value through `buildRunLog` and check `error.message`, `block.url`, navigations, requests, warnings and stderrTail. Clean for: a value equal to a full URL, with and without path and credentials; `https`, `HTTPS`; `site`, `test`, `site.test`, `user:pw@site.test`; `//site.test/cb`; port and `8080`; a path segment; a percent-encoded form and the browser path-encoded form (`%20`, `%25`, `%23`, `é`); a value spanning two URLs; host label `example`.

## Warnings
1. WARNING (privacy, spec MUST "lose its credentials ... whatever the recording typed"): a typed value that covers the `:` or `//` of the scheme separator, or a prefix of the URL up to the credentials, leaves the password in the log. `reduceLoosely` (`src/replay-run-log/domain/clean-log-text.ts:15-26`) only strips credentials when `://` survives the blanking. Reproduction (typed value, text `https://user:pw@site.test/cb?code=SECRET#f`):
   - `https:` -> `[redacted]//user:pw@site.test/cb`
   - `http:` (on an http URL) -> same shape
   - `https:/` -> `[redacted]/user:pw@site.test/cb`
   - `ps://` -> `htt[redacted]user:pw@site.test/cb`
   - `://user` and `https://user` -> `...:pw@site.test/cb`
   Query and fragment are gone in all cases; the user:password part stays, in `error.message`, navigations, requests and block. Narrow (the value must be exactly such a fragment and the URL must carry credentials), so this is not CRITICAL. Fix: when the loose path cannot find `://`, drop everything up to the last `@` of the authority-like prefix, or return `[url]`.
2. WARNING (archive): three MODIFIED requirements name headers that do not exist in the main specs, so an archive merge will not find them:
   - `specs/certificate-vault/spec.md:3` "Inspection in a child process" (main: no such header; text lives in "Import with verification", `openspec/specs/certificate-vault/spec.md:9`)
   - `specs/replay/spec.md:3` "Cancel is bounded" (no such header in `openspec/specs/replay/spec.md`)
   - `specs/tui/spec.md:3` "Relaunch with the legacy provider" (main: "Legacy provider relaunch", `openspec/specs/tui/spec.md:460`)
   Rename the deltas to the main headers, or make them ADDED.

## Delta spec scenarios
Value covering the scheme, equal to a scheme, browser path encoding, host label, signal during a replay, unbuildable log, old OpenSSL, lowercase debug and child ignoring SIGTERM each have a covering test in the passing suite (`clean-log-text.test.ts`, `build-run-log.test.ts`, `run-log-service.test.ts`, `legacy-provider-relaunch.test.ts`, `replay-runner.test.ts`).

## Mutation evidence (scratch worktree, removed afterwards)
| Mutation | Result |
| --- | --- |
| `replay-runner.ts`: forced `child.kill(true)` removed | RED: "escalates to a forced kill when the child ignores the first kill" |
| `clean-log-text.ts`: loose reduction returns the blanked text | RED in 3 tests (host label, scheme credentials, scheme and host covered) |
| `legacy-provider-relaunch.ts`: DEBUG match made case-sensitive | RED: "drops DEBUG and DEBUG_FILE whatever their case" |
| `openssl-legacy-provider.ts`: gate always true | RED in 7 tests (plus one unrelated gitignore test caused by the symlinked node_modules) |

## Docs coherence
README.md (lines 18, 343-349, 366, 485-500) and SECURITY.md (lines 66-79, 129, 138) agree on typed-value blanking in raw, percent and path forms, host labels, case-insensitive DEBUG removal, the OpenSSL gate for TUI restart, inspector and certificate replays, the Node range `^22.19.0 || >=24.5.0` and the run log written on quit, signal or crash. Every main spec has exactly one `## Requirements` section.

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
1. SUGGESTION: the forced kill only signals the direct child; a grandchild that ignores SIGTERM was left running in the probe and had to be killed by hand. Pre-existing, outside the finding.
2. SUGGESTION: README.md:343-349 has one over-long line after a re-wrap ("... provider, the flag is never passed ... If your Node.js build has no legacy provider, ..."); reflow the paragraph.

## Post-verify fixes

Both warnings above were fixed after this report was written and are ticked in
`tasks.md` as tasks 12-14:

- W1 (credential leak): fixed in commit 740aac5.
- W2 (delta spec headers): fixed in commit f366db0.

The PASS WITH WARNINGS verdict above describes the state at verification time;
no warning remains open at archive.
