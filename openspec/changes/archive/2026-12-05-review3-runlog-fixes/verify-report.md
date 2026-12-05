# Verify report: review3-runlog-fixes

Verified at HEAD 9f65d0d (`feat/certificate-vault`, PR #22). Strict TDD active.

## Verdict: FAIL (1 CRITICAL, 2 WARNING, 1 SUGGESTION)

## Tasks
All 7 tasks are checked and present in code (C3-1, C3-2, C3-3, D3-4, A3-2, A3-3, A3-1).

## Gates (checkout)
- `pnpm quality`: exit 0. 375 test files passed, 2 skipped; 4522 tests passed, 7 skipped.
- `pnpm test:coverage`: exit 0, same counts; all files 98.21 stmts, 94.8 branches, 98.28 funcs, 99.01 lines.
- `pnpm build`: exit 0.
- No timing flake.

## Findings

### CRITICAL
- `src/replay-run-log/domain/clean-log-text.ts:21-30` (`splitWrapper`): the "unbalanced `)`" rule keeps slicing the last character
  (not only punctuation) until `)` count <= `(` count. A URL holding one unbalanced `)` is cut in the middle, and the rest
  (query, fragment, userinfo) stays outside the reduced span. Probes, `cleanLogText(text, noValues)`:
  - `https://site.test/a)/b?token=SECRET#fragX` -> unchanged (whole URL leaks).
  - `page.goto: net::ERR at https://site.test/cb?note=a)b&token=SECRET#fragX` -> `https://site.test/cb)b&token=SECRET#fragX`.
  - `https://user:pw)12@site.test/x?q=SECRET#fragX` -> `[url])12@site.test/x?q=SECRET#fragX`.
  - `https://site.test/x(y)?q=SECRET)#fragX` -> `https://site.test/x(y))#fragX`.
  This breaks the spec requirement "URLs in free text are taken whole" (a URL MUST lose credentials, query and fragment) and the
  replay-run-log Privacy MUST. `)` is legal and raw in a serialized path, query and userinfo. Fix: trim only wrapper
  punctuation at the END (one `)` at a time, and only when it is the last character), never non-punctuation characters.
  Test gap: the only paren tests cover balanced pairs (`clean-log-text.test.ts:132`).

### WARNING
- `openspec/changes/review3-runlog-fixes/specs/replay-run-log/spec.md:30`: the MODIFIED block "Run written before the process
  exits" has the right header but is not the full block: the main spec's scenario "Quit during a replay"
  (`openspec/specs/replay-run-log/spec.md:154`) is missing, so archive would delete it. Add it back.
- `src/replay-run-log/domain/redact-values.ts:69` (`foldCase`) is length-preserving by design, but no test pins that.
  Mutation `foldCase = text.toLowerCase()` survives all 134 replay-run-log tests and leaks:
  `createValueRedactor(['hunter22-secret'])('İİİİ hunter22-secret end')` -> `İİİİ hunt[redacted]`. Also, the fold does not
  equate `ſ`/`s`, `ς`/`σ` or `İ`/`i̇` (the old `/giu` regex equated the first two). Not reachable through a URL parser
  (hosts become punycode), so it is low risk. Suggest `lower(upper(ch))` when the length is kept, plus a test with `İ` and `ß`.

### SUGGESTION
- `README.md:499-501`: "Quitting the UI, SIGINT, SIGTERM, SIGHUP ... or a crash ... the exit code is 130, 143, 129 and 1
  respectively" lists five events and four codes; quitting the UI exits 0.

## Checks passed
- MODIFIED header of the three modified requirements matches an existing `### Requirement:` line exactly (recording-capture
  `Waited URLs carry no path parameters`, replay-run-log `Run written before the process exits`); ADDED headers are new.
- C3-1 (apart from the CRITICAL): fuzz of 192 adversarial combinations (quotes and backticks in path, userinfo, query,
  fragment; nested URLs; wrappers `' \` ( ) [ ] < > { } " , . ;`) and 55,948 typed-value substring runs: no typed value, SECRET,
  credential, query or fragment survived (the paren family excluded).
- C3-2: 20,000-char and 30,000-char typed values are blanked and `run.json` content builds; multi-line 300x60 value and a
  stderr line quoting a line are `[redacted]`. `buildRunLog` 3000+3000 steps: 34 ms (was 59 s); 1000+1000: 13 ms.
  Overlap merging: `abcdef/defghi/cdefgh/ABCDEFGHIJ` cases blank as one span, nothing left over. Probe scripts:
  `/private/tmp/claude-501/s/800133669248/scratchpad/vv/`.
- D3-4: real child process test (`hangup-run-log.test.ts`) gets code 129 and a `cancelled` run.json; the listener is removed
  (`run-tui-app.ts`, `finally`).
- A3-2, A3-3, C3-3, A3-1: code, tests and docs present.

## Mutation results (scratch worktree, removed afterwards)
| Mutation | Result |
| --- | --- |
| C3-1 span regex back to excluding `'` and backtick | killed (3 tests) |
| C3-2 no overlap merge | killed (1 test) |
| C3-2 `foldCase = toLowerCase()` | SURVIVED (gap, see WARNING) |
| D3-4 listener not removed | killed |
| D3-4 SIGHUP not handled | killed (unit + real child) |
| D3-4 exit code 128 | killed |
| A3-2 case-sensitive env names | killed (2 tests) |
| A3-3 no pipe destroy | killed (10 s timeout) |
| C3-3 fire-and-forget cancel | killed (2 tests) |

## Commits since 5ec8c9c
Conventional Commits and no AI attribution in any commit. The two `Merge branch ...` commits are not Conventional
(git default; the PR is squash-merged).

## Post-verify fixes
Added at archive time. The findings above describe the state at verification time; every one was fixed afterwards.
- CRITICAL `splitWrapper` paren leak: fixed in 5773567 (trim only wrapper punctuation from a logged URL).
- `foldCase` length and the `ſ`/`ς` fold (the surviving mutation): fixed in 5773567 (fold long s and final sigma).
- Missing "Quit during a replay" scenario in the replay-run-log delta: restored in 07ed028.
- Tasks V3-1 to V3-3 are ticked in `tasks.md`.
