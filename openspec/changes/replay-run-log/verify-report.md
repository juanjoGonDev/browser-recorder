```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:aa0cf75f83bc3a4374e652bd0d446fe99a5b3b7c3a3b707f47f2524fcd031650
verdict: fail
blockers: 4
critical_findings: 4
requirements: 15/27
scenarios: 90/109
test_command: pnpm quality && pnpm test:coverage
test_exit_code: 0
test_output_hash: sha256:a3bc109b2b15d710a5779520ddd25f421b6011d6c651eb9271ff412393e96e8d
build_command: pnpm build
build_exit_code: 0
build_output_hash: sha256:6dd263537058384077f8a70db24a8c16b3ed9d09cd876da790fdba8f270e2588
```

## Verification Report

**Change**: replay-run-log
**Version**: delta specs: replay-run-log (new, 12 requirements), script-generation (1 modified, 3 added), replay (2 modified, 2 added), cli (1 modified), tui (2 added), script-library (3 modified, 1 added)
**Mode**: Strict TDD
**Candidate**: commits bf46413 through 5c94470 (7 commits: `docs`, `refactor`, 4 x `feat`, `docs`), verified at 5c94470.
**Isolation**: detached worktree `browser-recorder-worktrees/verify-runlog/browser-recorder` at 5c94470 (folder named `browser-recorder` so `production-services.test.ts` holds). `pnpm install --frozen-lockfile --offline` exit 0. Every gate and mutation probe ran there; it was removed with `git worktree remove --force`, the empty parent folder was deleted, and `git worktree list` no longer shows it. The main worktree moved on to 30ee91c meanwhile; none of those 7 later commits touch this change's source.
**Evidence revision**: sha256 of `5c94470 commit id + quality log + coverage log + build log + all mutation result tables`.
**Persistence**: the validator is unavailable (gentle-ai 3.7.0 has no `sdd-verify-validate` command; it exits with "unknown command"). The report is persisted because the orchestrator explicitly asked for it (same precedent as earlier changes). The envelope counts were checked by hand against the specs: 27 requirements, 109 scenarios.

### Completeness
| Metric | Value |
|--------|-------|
| Tasks total | 29 |
| Tasks complete | 29 |
| Tasks incomplete | 0 |

`tasks.md` at 5c94470 holds 29 checkboxes, all `[x]` (phases 1 to 6: 4 + 9 + 3 + 5 + 4 + 4). The launch prompt and the Engram tasks/apply-progress records say 34; that number does not match the file (S7).

### Build & Tests Execution
**Build**: Passed. `pnpm build` exit 0.

**Tests**: 3692 passed / 0 failed / 7 skipped (332 files passed, 2 skipped; the skips are the opt-in real-browser, headed-dialog and real-keystore tests). `pnpm quality` exit 0: typecheck (node, in-page, tests), `lint:strict` (0 warnings), `format:check`, `deadcode` (knip, clean), `deps:check` (no violations: 356 and 748 modules), `test`.

**Coverage**: `pnpm test:coverage` exit 0. All files: 98.13% statements, 94.84% branches, 98.31% functions, 98.96% lines.

### Mutation probes
Each probe changed one exact string, ran the listed tests, and restored the file (the tree was clean afterwards). Prelude probes exclude the golden test, which fails on any text change. 16 single-failure kills were re-run with the verbose reporter to confirm the failing test by name; the other rows give the test files that were run.

| ID | Mutation | Result | Failing test (named when confirmed) or scope run |
|----|----------|--------|-------------------------------------------------|
| M01 | block statuses `[403]` (429 dropped) | KILLED (5) | scope: unit/script-generation/block-prelude, unit/script-generation/script-prelude-failure, integration/script-generation/block-detection |
| M02 | block statuses `[429]` (403 dropped) | KILLED (6) | scope: unit/script-generation/block-prelude, unit/script-generation/script-prelude-failure, integration/script-generation/block-detection |
| M03 | any frame counts as main frame | KILLED (2) | scope: unit/script-generation/block-prelude, integration/script-generation/block-detection |
| M04 | any request counts as a document | KILLED (2) | scope: unit/script-generation/block-prelude, integration/script-generation/block-detection |
| M05 | a signature at status 200 is ignored | KILLED (10) | scope: unit/script-generation/block-prelude, unit/script-generation/script-prelude-failure, integration/script-generation/block-detection |
| M06 | support ID never extracted | KILLED (7) | scope: unit/script-generation/block-prelude, unit/script-generation/block-signatures, integration/script-generation/block-detection |
| M07 | child skips `SUPPORT_ID_FORMAT` | SURVIVED | equivalent: every `idPattern` already captures only the safe set (S1); scope: unit/script-generation/block-prelude, unit/script-generation/block-signatures |
| M08 | Cloudflare row needs only `Ray ID` | KILLED (1) | block-signatures > does not treat a Cloudflare 522 origin error as a block |
| M09 | `markers.some` instead of `every` | KILLED (3) | scope: unit/script-generation/block-signatures, unit/script-generation/block-prelude |
| M10 | scan cap 128 KiB | KILLED (1) | block-prelude > scans a body whose content type is absent and only its first 64 KiB |
| M11 | scan cap removed | KILLED (1) | scope: unit/script-generation/block-prelude |
| M12 | scan cap 1 KiB | SURVIVED | no test needs a signature beyond 1 KiB (W3); scope: unit/script-generation/block-prelude, integration/script-generation/block-detection |
| M13 | `content-length` > 1 MiB gate removed | SURVIVED | the test that names it is vacuous (C4); scope: unit/script-generation/block-prelude |
| M14 | redirect bodies read | KILLED (1) | scope: unit/script-generation/block-prelude |
| M15 | `rt.fail` not memoized | KILLED (3) | scope: unit/script-generation/failure-prelude, unit/script-generation/script-prelude-failure |
| M16 | `guard` returns the wait unraced | KILLED (3) | scope: unit/script-generation/failure-prelude, unit/script-generation/script-prelude-failure, integration/script-generation/block-detection |
| M17 | navigation wait (30 s) unguarded | KILLED (1) | script-prelude-failure > stops a wait for a navigation, a new tab and a file chooser at once |
| M18 | `nextPage` unguarded | KILLED (1) | script-prelude-failure > stops a wait for a navigation, a new tab and a file chooser at once |
| M19 | `filesSet` unguarded | KILLED (1) | script-prelude-failure > stops a wait for a navigation, a new tab and a file chooser at once |
| M20 | `pace` unguarded | KILLED (1) | script-prelude-failure > stops a step that waits for its offset as soon as a block arrives |
| M21 | `rt.at` no longer awaits `detection.idle()` | SURVIVED | W4; scope: unit/script-generation/script-prelude-failure, unit/script-generation/script-prelude, integration/script-generation/block-detection |
| M22 | `rt.settle` no longer awaits `detection.idle()` | SURVIVED | W4; scope: unit/script-generation/script-prelude-failure, unit/script-generation/settle-prelude, integration/script-generation/block-detection |
| M23 | `close()` before evidence capture | KILLED (2) | scope: unit/script-generation/failure-prelude, unit/script-generation/script-prelude-failure |
| M24 | `::error` printed before `::block` | KILLED (3) | scope: unit/script-generation/failure-prelude, unit/script-generation/script-prelude-failure, integration/script-generation/block-detection |
| M25 | `fail` runs after `done()`/abort | KILLED (2) | scope: unit/script-generation/failure-prelude, unit/script-generation/script-prelude-failure |
| M26 | abort no longer sets `isFinished` | SURVIVED | W5; scope: unit/script-generation/script-prelude-failure, unit/script-generation/script-prelude, unit/script-generation/script-prelude-signals, integration/script-generation/generated-script |
| M27 | evidence written with flag `w` | KILLED (1) | scope: unit/script-generation/evidence-prelude |
| M28b | run dir accepted when it is a symlink | KILLED (1) | scope: unit/script-generation/evidence-prelude, integration/script-generation/evidence-capture |
| M29 | relative run dir accepted | KILLED (1) | scope: unit/script-generation/evidence-prelude, integration/script-generation/evidence-capture |
| M30 | evidence sends `Runtime.enable` | KILLED (2) | scope: unit/script-generation/evidence-prelude, integration/script-generation/evidence-capture |
| M31 | 9 tabs captured | KILLED (1) | scope: unit/script-generation/evidence-prelude |
| M32 | child keeps the full `href` | KILLED (7) | scope: unit/script-generation/url-prelude, unit/script-generation/script-prelude-failure, unit/script-generation/request-prelude |
| M33 | child keeps `data:`/`blob:` payload | KILLED (3) | scope: unit/script-generation/url-prelude |
| M34 | request marker from 401 | KILLED (1) | scope: unit/script-generation/request-prelude |
| M35 | `onResponse` ignores `isFailed()` | SURVIVED | equivalent: `inspect` checks `isFailed()` again (S1); scope: unit/script-generation/block-prelude |
| P01 | parent keeps block URL raw | KILLED (1) | run-log-wiring > records a block with its evidence, the first error and no typed value or token |
| P02 | parent keeps request URL raw | SURVIVED | W2; scope: unit/replay, integration/composition/run-log-wiring |
| P03 | parent keeps navigation URL raw | KILLED (2) | scope: unit/replay, integration/composition/run-log-wiring |
| P04 | shared `reduceUrl` keeps `href` | KILLED (7) | scope: unit/shared, unit/replay, unit/replay-run-log |
| P05 | parent support ID up to 65 chars | KILLED (1) | run-markers > rejects a support ID over 64 characters |
| P06 | parent support ID any chars | KILLED (1) | scope: unit/replay |
| P07 | parent vendor any chars | KILLED (1) | scope: unit/replay |
| P08 | parent evidence name any text | KILLED (5) | scope: unit/replay |
| P09 | parent URL length unbounded | KILLED (1) | run-markers > rejects a url over 2048 characters |
| P10 | parent failure text any chars | KILLED (1) | scope: unit/replay |
| P11 | request cap 101 | KILLED (1) | run-observations > holds exactly 100 requests and says how many were omitted |
| P12 | navigation cap 199 | KILLED (1) | run-observations > holds exactly 200 navigations and counts the one over the cap |
| P13 | dropped count not incremented | KILLED (2) | scope: unit/replay |
| P14 | last block wins | KILLED (1) | scope: unit/replay |
| P15 | last error wins | KILLED (2) | scope: unit/replay, integration/composition/run-log-wiring |
| P16 | retention keeps 11 | KILLED (5) | scope: unit/replay-run-log, integration/replay-run-log |
| P17 | retention not sorted by name | SURVIVED | W1; scope: unit/replay-run-log, integration/replay-run-log |
| P18 | retention considers foreign entries | KILLED (1) | scope: unit/replay-run-log, integration/replay-run-log |
| P19 | retention may drop the run just written | KILLED (6) | scope: unit/replay-run-log, integration/replay-run-log |
| P20 | no `-2`…`-9` suffixes | KILLED (5) | scope: unit/replay-run-log, integration/replay-run-log |
| P21 | `runs/` created recursively | KILLED (3) | scope: integration/replay-run-log, integration/composition/run-log-wiring, integration/composition/production-services |
| P22 | run folder created recursively | KILLED (2) | scope: integration/replay-run-log, integration/composition/run-log-wiring |
| P23 | store removes any name | KILLED (1) | scope: integration/replay-run-log, unit/replay-run-log |
| P24 | free-text redaction removed | KILLED (2) | scope: unit/replay-run-log, integration/composition/run-log-wiring, e2e/cli-replay-run-log |
| P25 | URLs in free text kept | KILLED (1) | scope: unit/replay-run-log, integration/composition/run-log-wiring |
| P26 | `BROWSER_RECORDER_RUN_DIR` only set with a folder | KILLED (12) | scope: unit/replay, unit/composition, integration/composition |
| P27 | run dir set before `launchEnv` | KILLED (1) | replay-runner > run directory > never takes the value from the shell or from the launch environment |
| P28 | single-character press shows the key | KILLED (2) | scope: unit/shared, unit/replay-run-log, unit/cli |
| P29 | CLI prints `Run log:` on success too | KILLED (2) | scope: unit/cli, integration/composition/production-replay-server-trust |
| P30 | CLI never prints `Run log:` | KILLED (1) | run-replay-command > points at the run log on stderr after a failure |
| P31 | run-log wrapper `cancel` is a no-op | SURVIVED | full unit + integration suite, 3637 passed (C1); scope: unit, integration |
| P32 | cancelled run recorded as `failed` | SURVIVED | full unit + integration suite. The first run reported 1 failure in an unrelated file; the isolated re-run passed 3637/3637, so that failure counts as a timing flake (C1); scope: unit, integration |
| P33 | final snapshot forwarded early | KILLED (1) | run-log-wiring > writes run.json before the final snapshot is delivered, and forwards only running ones |
| P34 | folder reserved before planning | KILLED (1) | run-log-wiring > creates no folder when the launch fails before the spawn |
| P35 | unspawned folder not discarded | KILLED (1) | run-log-wiring > removes the folder again when the spawner refuses to start |

59 of 70 mutants killed. 2 survivors are equivalent (M07, M35). The 9 real survivors are C1 (P31, P32), C4 (M13), W1 (P17), W2 (P02), W3 (M12), W4 (M21, M22) and W5 (M26).

### Spec Compliance Matrix
Test files are abbreviated by base name. "Compositional" means the THEN is proved by two or more tests that each cover one link.

| Requirement | Scenario | Test | Result |
|-------------|----------|------|--------|
| RRL Run folder per replay | Folder created for a replay | run-log-wiring > reserves the folder right before the spawn and hands it to the script and the caller | COMPLIANT |
| RRL Run folder per replay | Distinct folders in the same instant | run-log-service > takes the next suffix when the instant is already used; run-folder-name > sorts a suffixed name before the next millisecond (P20) | COMPLIANT |
| RRL Run folder per replay | Pre-spawn failure leaves no log | run-log-wiring > creates no folder when the launch fails before the spawn (P34); > removes the folder again when the spawner refuses to start (P35) | COMPLIANT (compositional: the certificate hand-off and planning both run before the reservation) |
| RRL Run folder per replay | Standalone script | block-detection > still stops without a run directory and writes nothing | COMPLIANT |
| RRL Run record | Normal run | run-log-wiring > writes run.json before the final snapshot…; e2e > prints no run log line on a passing replay but still keeps the log; block-detection > lets ordinary pages pass (run dir empty) | COMPLIANT (compositional) |
| RRL Run record | Failing locator step | build-run-log > marks the running step failed, earlier ones passed and later ones not run | COMPLIANT |
| RRL Run record | Crash still leaves a log | build-run-log > reports a crash without a message with a plain sentence; replay-progress > fails when the process was killed by a signal; run-log-wiring writes on every `finished` | COMPLIANT (compositional) |
| RRL Run record | Atomic write | atomic-write-file > keeps the old file and removes the temp when rename fails for good; run-log-service > turns a write failure into a warning and does not prune | COMPLIANT (compositional) |
| RRL Run record | Warnings recorded | build-run-log > keeps no typed value… (warnings kept, cleaned); replay-progress > keeps the warnings when the replay still succeeds | COMPLIANT (compositional) |
| RRL Requests capture is capped | Only problems listed | request-prelude 399/400 and failed cases (M34); block-detection pass-through lists 404 and 403 | COMPLIANT |
| RRL Requests capture is capped | Cap | run-observations > holds exactly 100 requests and says how many were omitted (P11, P13); build-run-log copies dropped counts | COMPLIANT |
| RRL Privacy of the log | URL stripped | reduce-url and url-prelude shared table; run-markers > decodes a navigation marker and reduces its url again (M32, P03, P04) | COMPLIANT (request URLs: W2) |
| RRL Privacy of the log | Typed values absent | build-run-log > keeps no typed value…; run-log-wiring > records a block … no typed value or token; redact-values (select values); e2e typing (P24) | COMPLIANT (e2e on-disk check is vacuous, W6) |
| RRL Privacy of the log | Single-character key hidden | describe-step; build-run-log > names a single-character key press without the character and keeps Enter (P28) | COMPLIANT |
| RRL Privacy of the log | Unsafe support ID | block-signatures > drops an ID longer than 64 characters; run-markers markup and 65-char rejections (P05, P06) | COMPLIANT |
| RRL Evidence on failure | Evidence for each open page | evidence-prelude > writes the screenshot and the html of each tab; block-detection popup (both tabs); run-log-wiring evidence list | COMPLIANT |
| RRL Evidence on failure | Success has no evidence | block-detection > lets ordinary pages pass (run dir empty) | COMPLIANT |
| RRL Evidence on failure | Cancel adds no evidence | failure-prelude > adds nothing after the run is over (stubbed `isOver`); no test cancels a logged replay (P31, P32, M26 survive) | PARTIAL |
| RRL Evidence on failure | Closed page skipped | evidence-prelude > skips a closed page and still captures the others | COMPLIANT |
| RRL Evidence on failure | Evidence never printed | CLI and TUI print only the folder (run-replay-command, timeline-replay-screens); no test asserts that output lacks page text | PARTIAL |
| RRL Evidence on failure | No page instrumentation | evidence-capture > sends only the three DevTools methods, never Runtime or Console; > does not touch the page (M30) | COMPLIANT |
| RRL Block detection | F5 page with status 200 | block-detection > stops at an F5 page served with status 200…; e2e blocked run.json (M05, M06) | COMPLIANT |
| RRL Block detection | Rate limited by 429 | block-detection > stops at a 403 without signature and at a 429 (M01) | COMPLIANT |
| RRL Block detection | 403 without signature | block-prelude > blocks a 403 even when the body carries no signature (M02) | COMPLIANT |
| RRL Block detection | Popup blocked | block-detection > stops when a popup lands on a block page and keeps evidence of both tabs | COMPLIANT |
| RRL Block detection | Normal 200 is not a block | block-prelude > lets a 404 page and a page that mentions rejected pass; block-detection pass-through (M09) | COMPLIANT |
| RRL Block detection | Subresource and iframe ignored | block-prelude > ignores a 403 from an iframe document and from a subresource; block-detection (M03, M04) | COMPLIANT |
| RRL Block detection | Block before the last wait | script-prelude-failure > stops a wait for a navigation, a new tab and a file chooser at once (M17) | COMPLIANT |
| RRL Signature table | One vendor each | block-signatures > holds exactly one row each… | COMPLIANT |
| RRL Signature table | ID extracted per vendor | block-signatures vendor table | COMPLIANT |
| RRL Signature table | Signature without an ID | block-signatures > names the vendor and omits an unreadable ID | COMPLIANT |
| RRL Block fails the step | Message content | block-prelude message tests; failure-prelude; run-log-wiring run.json error and block | COMPLIANT |
| RRL Block fails the step | No retry | block-detection one block marker and exit 1; no retry path exists | COMPLIANT (compositional) |
| RRL Block fails the step | Block in the settle phase | script-prelude-failure > fails the settle phase when a block arrives while it waits | COMPLIANT (pending-body case unprotected, W4) |
| RRL Retention | Eleventh run drops the oldest | run-folder-name > removes the oldest run when an eleventh arrives; e2e > keeps the newest ten (P16) | COMPLIANT (order by name unprotected, W1) |
| RRL Retention | Foreign entries untouched | run-folder-name; run-log-service; node-run-log-store (P18, P23) | COMPLIANT |
| RRL Retention | Prune failure | run-log-service > keeps the result when pruning fails | COMPLIANT |
| RRL Retention | Retention per recording | run-log-service > leaves foreign entries and other recordings alone | COMPLIANT |
| RRL Run folder shown to the user | Path exposed | run-log-wiring > reserves the folder … and the caller | COMPLIANT |
| RRL Run folder shown to the user | No folder, no path | run-log-wiring > removes the folder again when the spawner refuses to start | COMPLIANT |
| RRL Local plaintext data | Ignored by git | gitignore.test (`recordings/` ignored) | COMPLIANT |
| RRL Local plaintext data | Documented | readback only (README "Run log", SECURITY.md); no docs test | PARTIAL |
| RRL Out of scope behaviors | No new dependency | dependency-pins > keeps patchright as the only runtime dependency | COMPLIANT |
| SG Progress markers | Markers | existing script-prelude and generated-script tests | COMPLIANT (unchanged) |
| SG Progress markers | Navigation marker sanitized | script-prelude-failure > prints navigation markers with reduced urls | COMPLIANT |
| SG Progress markers | Request marker only for problems | request-prelude 399/400 (M34) | COMPLIANT |
| SG Progress markers | Typed values in no marker | marker fields are fixed by construction; no test runs a script with a fill and scans its markers | PARTIAL |
| SG Script detects blocks | F5 200 fails the step | block-detection > stops at an F5 page served with status 200… | COMPLIANT |
| SG Script detects blocks | Standalone detection | block-detection > still stops without a run directory and writes nothing | COMPLIANT |
| SG Script detects blocks | No page code | evidence-capture CDP trace; block-prelude reads response events only | COMPLIANT |
| SG Script detects blocks | Output stays deterministic | generate-script > is byte-identical when generated twice | COMPLIANT |
| SG Script writes failure evidence | Failing step writes evidence | script-prelude-failure > reports, keeps evidence, closes the browser and exits with 1; evidence-prelude two tabs | COMPLIANT |
| SG Script writes failure evidence | Success writes none | block-detection pass-through | COMPLIANT |
| SG Script writes failure evidence | Abort writes none | failure-prelude with a stubbed `isOver` only (M26 survives) | PARTIAL |
| SG Script writes failure evidence | Variable unset | script-prelude-failure > writes no evidence and still fails when the run directory variable is missing | COMPLIANT |
| SG Script writes failure evidence | Capture problem is not the failure | failure-prelude > still reports, closes and releases when evidence capture throws | COMPLIANT |
| SG Script failure paths keep running | Recorded drift unaffected | existing generated-script drift tests | COMPLIANT (unchanged) |
| SG Script failure paths keep running | Hover warning unchanged | existing hover tests | COMPLIANT (unchanged) |
| Replay Progress parsing | Split chunk | existing split-lines and runner tests | COMPLIANT (unchanged) |
| Replay Progress parsing | Noise | parse-progress-line > treats a non-numeric step index as noise | COMPLIANT |
| Replay Progress parsing | Block marker folded | parse-progress-line > parses block and evidence markers; replay-progress > folds run markers | COMPLIANT |
| Replay Progress parsing | Malformed run-log marker | parse-progress-line > turns an invalid marker payload into a log line; run-markers rejections | COMPLIANT |
| Replay Exit handling | Failing step | existing | COMPLIANT (unchanged) |
| Replay Exit handling | Cancel | replay-runner cancel tests; the production path with a run folder goes through `withRunLog.cancel`, which no test runs (P31) | PARTIAL |
| Replay Exit handling | Navigation timeout | existing | COMPLIANT (unchanged) |
| Replay Exit handling | Success after settle | existing | COMPLIANT (unchanged) |
| Replay Exit handling | Cap warning in CLI | existing | COMPLIANT (unchanged) |
| Replay Exit handling | Cap warning in TUI | existing | COMPLIANT (unchanged) |
| Replay Exit handling | No settle on cancel | existing | COMPLIANT (unchanged) |
| Replay Exit handling | Blocked result | replay-progress > keeps the first script error and the step it names; run-log-wiring block test (P14, P15) | COMPLIANT |
| Replay Exit handling | Result carries the folder | run-log-wiring; replay-views; create-replay-command-services pass `runDirectory` with every snapshot | COMPLIANT (compositional) |
| Replay Replay writes the run log | Log after exit | run-log-wiring success test; run-log-service > prunes to ten after the write | COMPLIANT |
| Replay Replay writes the run log | Cancel recorded | none (P31, P32 survive the full suite; `run-log-wiring.ts` line 99 never runs) | UNTESTED |
| Replay Replay writes the run log | Folder creation fails | run-log-wiring > launches without a folder when the recording folder is gone and says so | COMPLIANT (spec wording drift, W8) |
| Replay Replay writes the run log | Log write fails | run-log-wiring > adds a warning, not a failure, when the log cannot be saved | COMPLIANT (W8) |
| Replay Replay writes the run log | Spawn contract otherwise unchanged | launch-replay, create-app-services, replay-runner exact env (P26, P27) | COMPLIANT |
| Replay Replay writes the run log | Pre-spawn failure | run-log-wiring > creates no folder when the launch fails before the spawn (P34) | COMPLIANT |
| Replay Blocks stop without retries | Fast failure | block-detection 429 within 2 s of the step | COMPLIANT |
| Replay Blocks stop without retries | Recording untouched | none | UNTESTED |
| CLI Output streams | Success | existing; run-replay-command > stays silent…; e2e passing stderr `''` | COMPLIANT |
| CLI Output streams | Failure | existing | COMPLIANT (unchanged) |
| CLI Output streams | Failure shows the run folder | run-replay-command > points at the run log on stderr after a failure; e2e blocked (P30) | COMPLIANT |
| CLI Output streams | Fallback warning | existing | COMPLIANT (unchanged) |
| CLI Output streams | Blocked by a WAF | e2e blocked (exit 1, `Run log:`, run.json F5 + ID); the `✖` text is asserted only in the child | PARTIAL |
| CLI Output streams | Blocked by 429 | child tests only | PARTIAL |
| CLI Output streams | Success has no run line | run-replay-command > stays silent…; production-replay-server-trust (P29) | COMPLIANT |
| CLI Output streams | No evidence content or typed values | e2e checks the token on a block and the secret on a passing run, never both on a failed run with evidence | PARTIAL |
| CLI Output streams | Pre-spawn failure has no run line | run-replay-command > prints no run log line when the failed run kept none; run-log-wiring pre-spawn | COMPLIANT (compositional) |
| TUI Run folder | Success shows the folder | timeline-replay-screens > shows the run folder when the replay succeeded | COMPLIANT |
| TUI Run folder | Failure shows the folder | timeline-replay-screens (failed) | COMPLIANT |
| TUI Run folder | No folder, no line | timeline-replay-screens > shows nothing about a folder while the replay runs or when there is none | COMPLIANT |
| TUI Run folder | Pure rendering | render-app > is a pure function of state and size (with `runDirectory: null` only) | PARTIAL |
| TUI Block message | F5 block | no TUI test renders a block message | PARTIAL |
| TUI Block message | Unknown vendor | same | PARTIAL |
| TUI Block message | Library stays usable | existing dismissal tests after a failed replay | COMPLIANT (compositional) |
| TUI Block message | No sensitive text | no TUI frame test with a token or a secret | PARTIAL |
| SL Storage layout | Create | existing | COMPLIANT (unchanged) |
| SL Storage layout | Runs folder ignored by listing | none | UNTESTED |
| SL Storage layout | Runs not created by the library | none | UNTESTED |
| SL Rename | Collision | existing | COMPLIANT (unchanged) |
| SL Rename | Same slug | existing | COMPLIANT (unchanged) |
| SL Rename | Runs carried by rename | file-system-recording-repository > carries runs/ along when a recording moves and drops it on remove | COMPLIANT |
| SL Delete | Declined | existing | COMPLIANT (unchanged) |
| SL Delete | Confirmed | existing | COMPLIANT (unchanged) |
| SL Delete | Runs deleted with the recording | file-system-recording-repository (same test) | COMPLIANT |
| SL Delete | Windows file locks on delete | existing retry tests | COMPLIANT (unchanged) |
| SL Delete | Locked evidence file | same retry options (`BROWSER_DIRECTORY_REMOVAL`) | COMPLIANT (compositional) |
| SL Run folders are not recording data | Change browser keeps runs | none | UNTESTED |
| SL Run folders are not recording data | Assign keeps runs | none | UNTESTED |

**Compliance summary**: 90/109 scenarios compliant, 13 partial, 6 untested. Requirements with every scenario compliant: 15/27.

### Correctness (Static Evidence)
| Requirement | Status | Notes |
|------------|--------|-------|
| Run folder per replay | Implemented | `reserveRunFolder` runs after `planReplay`; `runs/` and the folder use non-recursive `mkdir`; `-2`…`-9` on EEXIST; an unspawned folder is discarded. |
| Run record | Implemented | `withRunLog` writes `run.json` (temp file plus rename) before `finished` resolves, for every outcome. |
| Requests capture is capped | Implemented | 100 requests and 200 navigations with `droppedCount`; evidence capped at 8. |
| Privacy of the log | Implemented | URLs reduced in the child and again in the parent; free text cleaned (`cleanLogText`: URLs reduced, typed values of 4+ chars blanked, control chars replaced); single-char press hidden through the shared `describeStep`. |
| Evidence on failure | Implemented | CDP only (`Page.captureScreenshot`, `DOM.getDocument`, `DOM.getOuterHTML`), session detached in `finally`, `wx`, `page-<tab>` names, absolute non-symlink existing dir, 8 tabs, 3 s per call, 2 MiB HTML. `git grep` finds no `page.screenshot()`, `page.content()`, `evaluate`, `Runtime.enable` or `Console.enable` in the changed features. |
| Block detection / Signature table / Block fails the step | Implemented | Main-frame documents only (`isNavigationRequest`, `parentFrame() === null`, popups through `tabs.nextTab`); 403/429 or a row match at any status; 64 KiB scan; 3 s body race; one row per vendor rendered from `block-signatures.ts`. |
| Retention | Implemented | `selectRunsToRemove` keeps the run just written plus the newest 9 others, by sorted name, only names matching the folder pattern. |
| Run folder shown / CLI / TUI | Implemented | `LaunchedReplay.runDirectory`; CLI prints `Run log: <dir>` on stderr after a failure only; the TUI shows it on every finished outcome, sanitized and wrapped. |
| Script-library | Implemented | `runsPath(slug)` inside the recording folder; `move` and `remove` act on the whole folder; `write` touches only `recording.json` and `script.mjs`. |

**Checks the orchestrator asked for**

- Security and privacy: evidence goes through CDP only, as above. `evidence-capture.test.ts` records every method sent on the session and asserts exactly the three DOM/Page methods (no `Runtime.*`, no `Console.*`). A MutationObserver page stays at `mutations:0`, has no inline style and keeps its value, and a control test proves the probe does see a mutation. The child writes only `page-N.png`/`.html` with flag `wx` into a directory that must be absolute, exist, and not be a symlink (M27, M28b, M29 killed). `runs/` is never created recursively (P21, P22 killed). Typed values do not reach `run.json` (P24 killed). Threat matrix: the git rows are N/A, and the child boundary text matches the code: one env path (always set, P26 and P27 killed), fixed `wx` basenames, and field-validated JSON markers (P05 to P10 killed).
- Existing behaviour: the `isPassive` arming fix is intact (`if (!isFollowUp && !isPassive) settling.arm()`), and its tests pass (`does not re-arm on a passive step, so a late hop already committed still resolves`). Page-initiated `wait-for-url` tests pass. Client-certificate flows pass (`cli-replay-certificate`, `certificate-script`, the mTLS e2e).
- `production-replay-server-trust` masking is SOUND. `/Run log: .*/gu` replaces only the rest of that line, because `.` does not match a newline. That line holds only the run folder path, which differs by slug and by timestamp. Both failed runs print it, so equality after masking still proves the same lines in the same order. The success test in the same file still asserts `stderr` is exactly `''`. No real diff is hidden.
- Gates: `pnpm quality`, `pnpm test:coverage` and `pnpm build` each exit 0 at 5c94470.
- AGENTS.md: `src/replay-run-log/` follows domain/application/adapters and imports only its own layers and `src/shared/`. Only `src/composition/` wires it, and depcruise is clean with `.dependency-cruiser.json` unchanged. Lint limits hold (`lint:strict` passes with 0 warnings). The 7 commits are Conventional Commits with no AI attribution or `Co-Authored-By`. `package.json` stays 0.3.0 (origin/main is 0.2.0), so the minor bump in PR #22 covers it. README, SECURITY.md and the AGENTS.md features list (`replay-run-log`) match the code, except W9 and S6.

### Coherence (Design)
| Decision | Followed? | Notes |
|----------|-----------|-------|
| Block rule (main-frame doc, 403/429 or signature) | Yes | |
| Body read gates, 3 s race, 64 KiB scan | Yes | The 1 MiB gate is untested (C4), and so is the scan cap lower bound (W3). |
| Signature table rows and ID charsets | Yes | Cloudflare needs both markers. |
| Abort at once: memoized `rt.fail`, `::block` before `::error`, waits race `failure`, evidence before `close()` | Yes | `at` and `settle` await `idle()` as designed, but no test protects it (W4). |
| `createRuntime(context, { close })`; `fail` no-op after `done()`/abort | Yes | The abort part is untested (W5). |
| Markers as JSON, URLs reduced in child and parent | Yes | The parent's request URL re-reduction is untested (W2). |
| Folds, caps, first-wins | Yes | |
| run.json writer in the parent, atomic, injected `atomicWriteFile` | Yes | |
| Folder naming, non-recursive mkdir, suffixes | Yes | |
| Retention by name, newest 10 | Yes | The run just written is always kept (a refinement recorded in apply-progress). Sorting is untested (W1). |
| Child files and run-dir validation | Yes | |
| Env var always set after `launchEnv` | Yes | |
| Rename race: only `running` forwarded early | Yes | P33 killed. |
| Redaction of free text | Yes | Select values are also collected (refinement). |
| `describeStep` moved to the shared kernel | Yes | |
| Prelude split | Yes | It adds `url-`, `tabs-` and `request-prelude.ts`, recorded in apply-progress. |

### TDD Compliance
| Check | Result | Details |
|-------|--------|---------|
| TDD Evidence reported | Yes | Table in apply-progress.md, 28 rows |
| All tasks have tests | Yes | 24 of 24 code tasks name a test file. 1.1 (measurement), 2.2 (fixtures used by 2.3 and 2.9), 6.2 (docs), 6.3 (specs) and 6.4 (gate) are not code tasks. |
| RED confirmed (tests exist) | Yes | Every named test and support file exists at 5c94470 |
| GREEN confirmed (tests pass) | Yes | All named files pass in the `pnpm quality` run |
| Triangulation adequate | Warning | Survivors show single-direction tests: retention order (P17), scan cap lower bound (M12), request URL re-reduction (P02), abort flag (M26) |
| Safety Net for modified files | Yes | Modified-file rows state baselines (1.2 139/139, 1.4 312/313, 2.8 343/343, 3.x 34/34 and 33/33, 5.2 3170/3170, 5.3 120/120); the "N/A (new)" rows are new files in the diff |

**TDD Compliance**: 5/6 checks passed

### Test Layer Distribution (new test files)
| Layer | Tests | Files | Tools |
|-------|-------|-------|-------|
| Unit | 157 | 17 | vitest (preludes loaded as modules, pure domain, fakes) |
| Integration | 30 | 4 | vitest + headless Patchright (`block-detection`, `evidence-capture`), temp-dir fs (`node-run-log-store`, `run-log-wiring`) |
| E2E | 4 | 1 | built CLI on a temporary package root, loopback block site, headless |
| **Total** | **191** | **22** | |

22 more existing test files were modified (fixtures with `runDirectory`, exact env with `BROWSER_RECORDER_RUN_DIR: ''`, CLI/TUI/library additions).

### Changed File Coverage
| File | Line % | Branch % | Uncovered Lines | Rating |
|------|--------|----------|-----------------|--------|
| `src/composition/run-log-wiring.ts` | 88.23 | 100 | 79 (`catch` in `writeLog`), 99 (`cancel`) | Acceptable (line 99 is C1) |
| `src/replay-run-log/adapters/node-run-log-store.ts` | 96.29 | 92.3 | 76 | Excellent |
| `src/replay/domain/run-markers.ts` | 96.61 | 89.33 | 123, 178 | Excellent |
| `src/script-library/adapters/file-system-recording-repository.ts` | 95.55 | 80 | 57, 74 (pre-existing) | Excellent |
| `src/tui/application/replay-flow.ts` | 95.23 | 50 | pre-existing | Excellent |
| `src/composition/create-production-services.ts` | 96.66 | 100 | 105 (pre-existing) | Excellent |
| `src/replay/application/replay-runner.ts` | 98.27 | 95 | 105 | Excellent |
| `src/replay-run-log/domain/clean-log-text.ts` | 100 | 50 | unreadable-URL branch | Excellent |
| `src/replay-run-log/domain/build-run-log.ts` | 100 | 88.88 | — | Excellent |
| `src/cli/application/run-replay-command.ts`, `src/cli/domain/format-result.ts`, `launch-replay.ts`, `replay-views.ts`, `create-app-services.ts`, `create-replay-command-services.ts`, `run-log-service.ts`, `redact-values.ts`, `run-folder-name.ts`, `run-log.ts`, `parse-progress-line.ts`, `replay-progress.ts`, `run-observations.ts`, `reduce-url.ts`, `replay-screen.ts` | 100 | 83 to 100 | — | Excellent |

**Average changed file coverage**: 98.6% lines across the 24 executable files above. The 9 prelude string modules (`block-`, `evidence-`, `failure-`, `request-`, `script-`, `scroll-`, `settle-`, `tabs-`, `url-prelude.ts`) report 100% only because the runtime is a string constant. Their real protection is the loaded-prelude tests and the mutation probes above. `block-signatures.ts` and `generate-script.ts` are 100%.

### Assertion Quality
| File | Line | Assertion | Issue | Severity |
|------|------|-----------|-------|----------|
| `tests/unit/script-generation/block-prelude.test.ts` | 127-145 | second `receive` (text/html, `content-length` 1 MiB + 1) then `expect(body).not.toHaveBeenCalled()` | The first 403 already failed the run, so `onResponse` drops the second response at `isFailed()` and the 1 MiB gate never runs. M13 (gate removed) survives. | CRITICAL |
| `tests/e2e/cli-replay-run-log.test.ts` | 74-78, 152 | `expect(allTextUnder(folder)).not.toContain(SECRET)` | `allTextUnder` decodes UTF-8 files as `latin1`, and `SECRET` contains `€`, so it can never match. Checked: `Buffer.from(JSON.stringify({x:'p@ss-€-secret'})).toString('latin1').includes('p@ss-€-secret') === false`. | WARNING |

No tautologies, ghost loops or orphan empty checks. The loops in the changed tests iterate fixed literal arrays. `toBeDefined()` in the e2e is followed by value assertions.

**Assertion quality**: 1 CRITICAL, 1 WARNING

### Quality Metrics
**Linter**: No errors (`lint:strict`, max-warnings 0)
**Type Checker**: No errors (node, in-page, tests)

### Issues Found
**CRITICAL** (all are missing or vacuous tests; no production defect was found):
- C1: Cancelling a logged replay is untested. Every production replay with a run folder is wrapped by `withRunLog`. P31 makes its `cancel` a no-op, which would silently break cancel in the TUI and the CLI. P32 records a cancelled run as `failed`. Both survive the whole unit and integration suite (3637 passed), and coverage shows `run-log-wiring.ts` line 99 never runs. Scenarios: replay "Cancel recorded" (UNTESTED), replay "Cancel" and RRL "Cancel adds no evidence" (PARTIAL). Fix: in `run-log-wiring.test.ts`, call `launched.live.cancel()` on a running fake child. Assert that the child receives the abort (or is killed), that `finished` is `cancelled`, that `run.json` has `outcome: "cancelled"`, and that no `page-*` file exists.
- C2: Four script-library scenarios have no test: "Runs folder ignored by listing" (including a `runs` file instead of a folder), "Runs not created by the library" (create, rename, regenerate), "Change browser keeps runs" and "Assign keeps runs". The code meets them by construction, but nothing guards them.
- C3: Replay "Recording untouched" has no test. Fix: the e2e blocked test can compare `recording.json` and `script.mjs` before and after the run.
- C4: `block-prelude.test.ts` > "never reads a body that is not text or is larger than 1 MiB, but keeps the status rule" is vacuous for its second case (see Assertion Quality). The 1 MiB `content-length` gate has no working test (M13 survives). Fix: give each case its own `rig()`.

**WARNING**:
- W1: Retention order by name is untested (P17 survives). Every retention test feeds names that are already sorted, and the memory store keeps insertion order. `readdir` order is not guaranteed (ext4 uses hash order), so losing `.sort()` would delete arbitrary runs. Shuffle the names in `run-folder-name.test.ts`.
- W2: The parent's re-reduction of `::request` URLs is untested (P02 survives). Navigation (P03) and block (P01) URLs are covered.
- W3: The scan cap has no lower-bound test (M12: a 1 KiB cap passes every test, including the real browser ones). Add a signature near 60 KiB that must still match.
- W4: `rt.at` and `rt.settle` awaiting `detection.idle()` is untested (M21, M22 survive). The design's "no action runs on a block page" is unprotected, and so is a block whose body is still being read when the network goes quiet.
- W5: "Abort writes none" is covered only by `failure-prelude.test.ts` with a stubbed `isOver`. The abort handler setting `isFinished` is untested (M26 survives).
- W6: The e2e on-disk secret assertion is vacuous (latin1 decoding with a non-ASCII secret; see Assertion Quality). Other tests cover the behaviour with an ASCII secret.
- W7: 13 scenarios are only PARTIAL: Cancel adds no evidence, Evidence never printed, Documented, Typed values in no marker, Abort writes none, Exit handling Cancel, CLI Blocked by a WAF, CLI Blocked by 429, CLI No evidence content or typed values, TUI Pure rendering, TUI F5 block, TUI Unknown vendor, TUI No sensitive text. The CLI never has its `✖` line asserted for a block, and no TUI frame is rendered with a block message.
- W8: Spec text was not reconciled with design and code in 6.3. Replay "Folder creation fails" says the script is spawned "without `BROWSER_RECORDER_RUN_DIR`", but the design and the code set it empty. "Log write fails" says "no error reaches the user", and "Folder creation fails" says "the result is the usual one", but the code adds a visible warning ("The run log could not be saved (ENOENT)." / "This run will not be logged: …"). On a successful CLI run whose log cannot be saved, stderr is then not empty. Align the spec or the code.
- W9: SECURITY.md says `run.json` "holds no typed value (they are blanked from every text)". Redaction only blanks values of 4 or more characters (a design choice), so a shorter typed value quoted in an engine message would stay. Reword the claim.

**SUGGESTION**:
- S1: M07 and M35 are equivalent mutants. The child's `SUPPORT_ID_FORMAT` check repeats what the row patterns already enforce, and `onResponse` repeats `inspect`'s `isFailed()` check. Keep them as defence in depth or drop them.
- S2: block-detection "fails a wait-for-url at once instead of after its 30 s timeout" does not reach the navigation-wait guard, because the block lands before the wait starts. Only the unit test kills M17. Delay the block route so that it answers during the wait.
- S3: Arming now happens after `detection.idle()`. A page-initiated hop that commits while a body read is pending counts as "before the action". This is harmless for passive steps (the fix is intact), but worth a line in the design.
- S4: 5c94470 is labelled `docs:` but also adds the e2e test. With squash merge this is cosmetic.
- S5: The run dir is validated once, when the runtime is created. Re-checking `lstat` at capture time would close a small local-only TOCTOU window.
- S6: SECURITY.md's "the replay never runs code in the page" is broader than the scroll runtime, which runs in an isolated world. "Evidence capture runs no code in the page" is exact.
- S7: The task count recorded in Engram (`sdd/replay-run-log/tasks`, `apply-progress`: "34/34") does not match `tasks.md` (29). Correct the records.

### Verdict
FAIL
All 29 tasks are done, and all gates exit 0. 59 of 70 mutants are killed, and every area the orchestrator listed has killed mutants. Four listed areas still have a surviving mutant: retention order (P17), the parent re-reduction of request URLs (P02), the scan cap lower bound (M12), and cancel/abort (M26, P31, P32). Six scenarios have no test, one of them cancel: the cancel path that every logged replay uses is untested (P31 and P32 survive the full suite). The fixes are test-only.
