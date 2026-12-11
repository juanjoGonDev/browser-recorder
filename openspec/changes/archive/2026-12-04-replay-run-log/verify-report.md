```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:3a9f99f447bfa1f120d41eaacf49109d5110ce76180802dca9685d11bc73cd93
verdict: pass
blockers: 0
critical_findings: 0
requirements: 21/27
scenarios: 103/109
test_command: pnpm quality && pnpm test:coverage
test_exit_code: 0
test_output_hash: sha256:fe5765a3cff9ca9ff71c166fb3fc823c26549d7ee4723e9ef153fdfa31c12b4f
build_command: pnpm build
build_exit_code: 0
build_output_hash: sha256:fb4101da56894142705c586aed3b44db5626439041bc6e585ccdcccbebf1941d
```

## Verification Report (re-verify after remediation)

**Change**: replay-run-log
**Version**: delta specs: replay-run-log (new, 12 requirements), script-generation (1 modified, 3 added), replay (2 modified, 2 added), cli (1 modified), tui (2 added), script-library (3 modified, 1 added). 27 requirements, 109 scenarios (counted from `specs/*/spec.md`).
**Mode**: Strict TDD
**Candidate**: branch `feat/runlog-verify-fixes` at 1ff991f, three remediation commits on top of 4f03cde: 09e9a62 (`test`), 599b7aa (`fix`, production change in `src/tui/render/screens/replay-screen.ts`), 1ff991f (`docs`).
**Isolation**: worktree `browser-recorder-worktrees/runlog-fix/browser-recorder`. Every gate and mutation probe ran there; each mutant was reverted and `git status --short` was empty after every batch. The main worktree was not touched.
**Evidence revision**: sha256 of `1ff991f commit id + both quality logs + isolated re-run log + coverage log + build log + all mutation result tables + TUI probe output`. `test_output_hash` covers the second `pnpm quality` log plus the coverage log.
**Persistence**: the validator is still unavailable (gentle-ai 3.7.0 answers `unknown command "sdd-verify-validate"`). The report is persisted because the orchestrator explicitly asked for it, as in the previous run. Envelope counts were checked by hand against the specs.

### Previous run (FAIL, Engram #1797, verified at 5c94470)
Verdict FAIL with 4 CRITICAL, 9 WARNING and 7 SUGGESTION. All gates exited 0 and 59 of 70 mutants were killed, but 9 real mutants survived. The CRITICAL findings were all missing or vacuous tests, with no production defect found:
- C1: cancelling a logged replay was untested (P31, P32).
- C2: four script-library `runs/` scenarios had no test.
- C3: "Recording untouched" had no test.
- C4: the 1 MiB body-gate test was vacuous (M13).

The warnings were:
- W1: retention order (P17).
- W2: request URL re-reduction (P02).
- W3: lower bound of the scan cap (M12).
- W4: idle waits in `at` and `settle` (M21, M22).
- W5: abort flag (M26).
- W6: the e2e secret scan decoded with latin1.
- W7: 13 PARTIAL scenarios.
- W8: spec wording drift.
- W9: an overbroad SECURITY.md claim.

Compliance was 90 of 109 scenarios and 15 of 27 requirements.

### Completeness
| Metric | Value |
|--------|-------|
| Tasks total | 40 |
| Tasks complete | 40 |
| Tasks incomplete | 0 |

`tasks.md` holds 40 checkboxes, all `[x]`: phases 1 to 6 (29 tasks) and phase 7, verify remediation, 7.1 to 7.11. The Engram records `sdd/replay-run-log/tasks` (#1786) and `apply-progress` (#1793) now say 29 + 11 = 40, which closes the previous S7.

### Build & Tests Execution
**Build**: Passed. `pnpm build` exit 0.

**Tests**: `pnpm quality` was run twice.
- First run: exit 1. `tests/integration/script-generation/evidence-capture.test.ts` > "writes a real png and only the files of the run directory" found no `page-1.png` after 71 ms, while another suite ran on the machine. The remediation does not touch that file; its last change is 0c43a6f. One isolated re-run of the file passed 7/7.
- Second full run, on the clean tree after the mutation probes: exit 0. 3720 passed / 0 failed / 7 skipped (334 files passed, 2 skipped; the skips are the opt-in real-browser, headed and real-keystore tests).

The static gates of `pnpm quality` passed in both runs: typecheck (node, in-page, tests), `lint:strict` (0 warnings), `format:check`, `deadcode` (knip) and `deps:check` (no violations: 356 and 750 modules). `.dependency-cruiser*.json`, the ESLint config, `package.json` and `.npmrc` are unchanged by the remediation.

**Coverage**: `pnpm test:coverage` exit 0: 3720 passed, 7 skipped. All files: 98.15% statements, 94.84% branches, 98.36% functions, 98.98% lines.

### Mutation probes
Each mutant changed exact strings, ran the listed tests with the verbose reporter, and restored the files. Each kill below names the test that failed. A kill in a narrower scope also implies a kill in the full suite.

**Mutants named by the previous report (all 9 previously survived)**
| ID | Mutation | Result | Killing test |
|----|----------|--------|--------------|
| P31 | run-log wrapper `cancel` is a no-op | KILLED (1) | run-log-wiring > records a cancelled run: aborts the child, logs cancelled and writes no evidence |
| P32 | cancelled run recorded as `failed` | KILLED (1) | same test |
| P17 | retention not sorted by name | KILLED (2) | run-folder-name > orders by name whatever order the directory listed them in; run-log-service > prunes the oldest runs even when the store lists them newest first |
| P02 | parent keeps the request URL raw | KILLED (1) | run-markers > reduces the url of a request marker again, as a child may send a full one |
| M12 | scan cap 1 KiB | KILLED (1) | block-prelude > still finds a signature that starts 60 KiB into the body |
| M13 | 1 MiB `content-length` gate removed | KILLED (1) | block-prelude > never reads a body larger than 1 MiB, but keeps the status rule |
| M21 | `rt.at` no longer awaits `detection.idle()` | KILLED (1) | script-prelude-failure > does not let a step act on a page whose body is still being checked |
| M22 | `rt.settle` no longer awaits `detection.idle()` | KILLED (1) | script-prelude-failure > does not end the settle phase while a page body is still being checked |
| M26 | abort no longer sets `isFinished` | KILLED (1) | script-prelude-failure > writes no evidence and prints no error for a failure that arrives after an abort |

**New mutants for C2, C3 and W6**
| ID | Mutation | Result | Killing test |
|----|----------|--------|--------------|
| C2a | repository `write` creates `runs/` | KILLED (2) | library-runs-folder > lists a recording as valid…; > never creates runs/ when a recording is created, renamed or regenerated |
| C2b | repository `writeScript` (regenerate) creates `runs/` | KILLED (1) | library-runs-folder > never creates runs/ … |
| C2c | repository `write` moves `runs/` away | KILLED (2) | library-runs-folder > leaves the run folders untouched when the browser is changed; > … when a certificate is assigned and unassigned |
| C2d | `read` rejects a recording whose `runs` is a file | KILLED (1) | library-runs-folder > lists a recording as valid whether runs/ holds run folders or is a stray file |
| C2e | `read` rejects a recording that has a `runs/` folder | KILLED (3) | listing, change-browser and assign tests |
| C2f | repository `write` rewrites every `runs/*/run.json` | KILLED (2) | change-browser and assign tests |
| C3 | `regenerateScript` rewrites `recording.json` (stamps `updatedAt`) | KILLED (1) | e2e > leaves recording.json and script.mjs byte for byte unchanged by a blocked replay (line 175) |
| W6a | `run.json` step `kind` carries the raw fill value (a leak into `run.json` only) | KILLED (1) | e2e > never writes a typed secret or a query token… (line 211, the on-disk check) |
| W6a-control | W6a plus the old `latin1` decoding in `allTextUnder` | SURVIVED | Expected: it proves the old check was vacuous and that the UTF-8 fix is what kills W6a |
| W6b | `describeStep` appends the fill value (the apply-progress W6 mutant) | KILLED (1) | e2e, same test, but line 213 (the stdout/stderr check), not the on-disk check (see S3) |

**Mutants of the 599b7aa production fix**
| ID | Mutation | Result | Killing test or note |
|----|----------|--------|----------------------|
| T1 | back to the single, unwrapped failure line | KILLED (1) | render-app > renders a blocked replay with the block message and the run folder at 80x24 |
| T2 | step rows ignore the extra failure lines | KILLED (1) | timeline-replay-screens > wraps a long block message instead of cutting its support ID, within the height |
| T3 | one row more reserved than needed (`closing.length` instead of `closing.length - 1`) | SURVIVED | Not equivalent: every replay screen would show one step row fewer. No test pins the replay screen's row budget; this gap predates the fix (S1). Scope: all of `tests/unit/tui`, 575 passed |
| T4 | failure text not sanitized | KILLED (1) | timeline-replay-screens > strips control sequences from a block message |

All 9 previously named mutants and all C2, C3 and W6 mutants are killed. The only survivors are the expected W6a-control and T3, which is not equivalent and predates the fix. M07 and M35 stay equivalent, as before (S1 of the previous run, skipped with a sound reason).

### Production fix 599b7aa (TUI failure line wraps)
- **Correct**: `closingLines` returns the rule, or the sanitized `✖ <message>` wrapped by `wrapText` to `context.width`. The step-row budget subtracts the extra rows (`closing.length - 1`), so header plus steps equals the height whenever at least one step row fits (T2 is killed). `wrapText` splits words longer than the width, so no body line exceeds it.
- **At 80 columns**: a probe of the real `renderApp` at 80x24 (`tui-probe2.out`) shows a realistic F5 block whole on 2 rows, with no ellipsis and the 20-digit support ID on one line: `✖ Blocked by F5 at https://shop.example.com/account/login (HTTP 200, support` / `ID 12345678901234567890)`. The run folder and 14 step rows remain. The new render-app frame test pins the same at 80x24, and T1 proves that it fails without the fix.
- **Long messages**: in every probe the frame keeps exactly 24 lines of 80 cells, and `box` clips the body, so the layout never breaks. The wrap is unbounded, though, and covers every line of the message (W1 below):
  - A Patchright error with a 12-line call log takes 13 rows and leaves 3 step rows. Before the fix it took 1 row.
  - A block on a 2 KB URL path fills the whole body: no step rows remain, and the tail with the support ID is clipped without an ellipsis.
- **Lint limits**: `closingLines` has 8 lines and the file 154 lines. `lint:strict` passes with 0 warnings and `format:check` passes.

### Spec Compliance Matrix
Test files are abbreviated by base name. "Compositional" means two or more tests each prove one link of the THEN.

| Requirement | Scenario | Test | Result |
|-------------|----------|------|--------|
| RRL Run folder per replay | Folder created for a replay | run-log-wiring > reserves the folder right before the spawn… | COMPLIANT |
| RRL Run folder per replay | Distinct folders in the same instant | run-log-service suffix test; run-folder-name suffix ordering (P20) | COMPLIANT |
| RRL Run folder per replay | Pre-spawn failure leaves no log | run-log-wiring pre-spawn and refused-spawn tests (P34, P35) | COMPLIANT (compositional) |
| RRL Run folder per replay | Standalone script | block-detection > still stops without a run directory and writes nothing | COMPLIANT |
| RRL Run record | Normal run | run-log-wiring final-snapshot test; e2e passing run keeps the log | COMPLIANT (compositional) |
| RRL Run record | Failing locator step | build-run-log step statuses | COMPLIANT |
| RRL Run record | Crash still leaves a log | build-run-log crash message; replay-progress signal kill; wiring writes on every `finished` | COMPLIANT (compositional) |
| RRL Run record | Atomic write | atomic-write-file; run-log-service write failure | COMPLIANT (compositional) |
| RRL Run record | Warnings recorded | build-run-log; replay-progress warnings | COMPLIANT (compositional) |
| RRL Requests capture is capped | Only problems listed | request-prelude 399/400 (M34); block-detection pass-through | COMPLIANT |
| RRL Requests capture is capped | Cap | run-observations 100 requests (P11, P13) | COMPLIANT |
| RRL Privacy of the log | URL stripped | reduce-url and url-prelude; run-markers navigation and, new, request re-reduction (M32, P02, P03, P04) | COMPLIANT |
| RRL Privacy of the log | Typed values absent | build-run-log; run-log-wiring block test; redact-values; e2e on-disk check now decodes UTF-8 (W6a killed, P24) | COMPLIANT |
| RRL Privacy of the log | Single-character key hidden | describe-step; build-run-log (P28) | COMPLIANT |
| RRL Privacy of the log | Unsafe support ID | block-signatures; run-markers (P05, P06) | COMPLIANT |
| RRL Evidence on failure | Evidence for each open page | evidence-prelude; block-detection popup | COMPLIANT |
| RRL Evidence on failure | Success has no evidence | block-detection > lets ordinary pages pass | COMPLIANT |
| RRL Evidence on failure | Cancel adds no evidence | run-log-wiring cancelled run (P31, P32) for the outcome; script-prelude-failure abort test (M26) for the child | COMPLIANT (compositional) |
| RRL Evidence on failure | Closed page skipped | evidence-prelude closed page | COMPLIANT |
| RRL Evidence on failure | Evidence never printed | CLI and TUI print only the folder; no test asserts that the output of a failed run with evidence lacks page text or HTML | PARTIAL (no reason recorded, W2) |
| RRL Evidence on failure | No page instrumentation | evidence-capture CDP trace (M30) | COMPLIANT |
| RRL Block detection | F5 page with status 200 | block-detection F5 200; e2e (M05, M06) | COMPLIANT |
| RRL Block detection | Rate limited by 429 | block-detection 403/429 (M01); e2e 429 line | COMPLIANT |
| RRL Block detection | 403 without signature | block-prelude (M02) | COMPLIANT |
| RRL Block detection | Popup blocked | block-detection popup | COMPLIANT |
| RRL Block detection | Normal 200 is not a block | block-prelude; block-detection (M09) | COMPLIANT |
| RRL Block detection | Subresource and iframe ignored | block-prelude; block-detection (M03, M04) | COMPLIANT |
| RRL Block detection | Block before the last wait | script-prelude-failure (M17); new block-detection > fails a wait-for-url that is already waiting when the block answers | COMPLIANT |
| RRL Signature table | One vendor each | block-signatures | COMPLIANT |
| RRL Signature table | ID extracted per vendor | block-signatures vendor table | COMPLIANT |
| RRL Signature table | Signature without an ID | block-signatures | COMPLIANT |
| RRL Block fails the step | Message content | block-prelude message tests; failure-prelude; run-log-wiring | COMPLIANT |
| RRL Block fails the step | No retry | block-detection one block marker and exit 1 | COMPLIANT (compositional) |
| RRL Block fails the step | Block in the settle phase | script-prelude-failure settle tests, including the pending-body case (M22) | COMPLIANT |
| RRL Retention | Eleventh run drops the oldest | run-folder-name; e2e newest ten (P16); order now independent of listing order (P17) | COMPLIANT |
| RRL Retention | Foreign entries untouched | run-folder-name; run-log-service; node-run-log-store (P18, P23) | COMPLIANT |
| RRL Retention | Prune failure | run-log-service | COMPLIANT |
| RRL Retention | Retention per recording | run-log-service | COMPLIANT |
| RRL Run folder shown to the user | Path exposed | run-log-wiring | COMPLIANT |
| RRL Run folder shown to the user | No folder, no path | run-log-wiring refused spawn | COMPLIANT |
| RRL Local plaintext data | Ignored by git | gitignore.test | COMPLIANT |
| RRL Local plaintext data | Documented | readback only: README lines 392 and 438, SECURITY.md lines 57 to 70 describe the folder, the plaintext evidence and the newest 10 runs | PARTIAL (reason recorded: no docs test) |
| RRL Out of scope behaviors | No new dependency | dependency-pins | COMPLIANT |
| SG Progress markers | Markers | existing script-prelude and generated-script tests | COMPLIANT (unchanged) |
| SG Progress markers | Navigation marker sanitized | script-prelude-failure | COMPLIANT |
| SG Progress markers | Request marker only for problems | request-prelude (M34) | COMPLIANT |
| SG Progress markers | Typed values in no marker | fixed marker fields by construction; e2e checks run.json and the CLI streams, not the raw child stdout | PARTIAL (reason recorded) |
| SG Script detects blocks | F5 200 fails the step | block-detection | COMPLIANT |
| SG Script detects blocks | Standalone detection | block-detection | COMPLIANT |
| SG Script detects blocks | No page code | evidence-capture CDP trace; block-prelude | COMPLIANT |
| SG Script detects blocks | Output stays deterministic | generate-script byte-identical | COMPLIANT |
| SG Script writes failure evidence | Failing step writes evidence | script-prelude-failure; evidence-prelude | COMPLIANT |
| SG Script writes failure evidence | Success writes none | block-detection pass-through | COMPLIANT |
| SG Script writes failure evidence | Abort writes none | script-prelude-failure > writes no evidence and prints no error for a failure that arrives after an abort (stdin `abort`, exit 130, run dir empty; M26) | COMPLIANT |
| SG Script writes failure evidence | Variable unset | script-prelude-failure | COMPLIANT |
| SG Script writes failure evidence | Capture problem is not the failure | failure-prelude | COMPLIANT |
| SG Script failure paths keep running | Recorded drift unaffected | existing | COMPLIANT (unchanged) |
| SG Script failure paths keep running | Hover warning unchanged | existing | COMPLIANT (unchanged) |
| Replay Progress parsing | Split chunk | existing | COMPLIANT (unchanged) |
| Replay Progress parsing | Noise | parse-progress-line | COMPLIANT |
| Replay Progress parsing | Block marker folded | parse-progress-line; replay-progress | COMPLIANT |
| Replay Progress parsing | Malformed run-log marker | parse-progress-line; run-markers | COMPLIANT |
| Replay Exit handling | Failing step | existing | COMPLIANT (unchanged) |
| Replay Exit handling | Cancel | replay-runner cancel tests (kill); run-log-wiring forwards cancel to the child (P31) | COMPLIANT (compositional) |
| Replay Exit handling | Navigation timeout | existing | COMPLIANT (unchanged) |
| Replay Exit handling | Success after settle | existing | COMPLIANT (unchanged) |
| Replay Exit handling | Cap warning in CLI | existing | COMPLIANT (unchanged) |
| Replay Exit handling | Cap warning in TUI | existing | COMPLIANT (unchanged) |
| Replay Exit handling | No settle on cancel | existing | COMPLIANT (unchanged) |
| Replay Exit handling | Blocked result | replay-progress; run-log-wiring (P14, P15) | COMPLIANT |
| Replay Exit handling | Result carries the folder | run-log-wiring; replay-views; create-replay-command-services | COMPLIANT (compositional) |
| Replay Replay writes the run log | Log after exit | run-log-wiring; run-log-service | COMPLIANT |
| Replay Replay writes the run log | Cancel recorded | run-log-wiring > records a cancelled run… (`finished` and `run.json` both `cancelled`; P31, P32) | COMPLIANT |
| Replay Replay writes the run log | Folder creation fails | run-log-wiring > launches without a folder… (empty variable, warning); spec text now matches | COMPLIANT |
| Replay Replay writes the run log | Log write fails | run-log-wiring > adds a warning, not a failure…; spec text now matches | COMPLIANT |
| Replay Replay writes the run log | Spawn contract otherwise unchanged | launch-replay, create-app-services, replay-runner (P26, P27) | COMPLIANT |
| Replay Replay writes the run log | Pre-spawn failure | run-log-wiring (P34) | COMPLIANT |
| Replay Blocks stop without retries | Fast failure | block-detection 429 within 2 s | COMPLIANT |
| Replay Blocks stop without retries | Recording untouched | e2e > leaves recording.json and script.mjs byte for byte unchanged by a blocked replay (C3 killed) | COMPLIANT |
| CLI Output streams | Success | run-replay-command; e2e passing stderr `''` | COMPLIANT |
| CLI Output streams | Failure | existing | COMPLIANT (unchanged) |
| CLI Output streams | Failure shows the run folder | run-replay-command; e2e (P30) | COMPLIANT |
| CLI Output streams | Fallback warning | existing | COMPLIANT (unchanged) |
| CLI Output streams | Blocked by a WAF | e2e `✖` line has `Blocked by F5`, the reduced URL and `HTTP 200, support ID …`, exit 1, `Run log:`; step naming from format-result; 2 s from block-detection | COMPLIANT (compositional) |
| CLI Output streams | Blocked by 429 | e2e `✖` line `Blocked at …/too-many`, `HTTP 429`, exit 1 | COMPLIANT |
| CLI Output streams | Success has no run line | run-replay-command; production-replay-server-trust (P29) | COMPLIANT |
| CLI Output streams | No evidence content or typed values | e2e checks the token on a blocked run with evidence and the secret on a passing run; no failed run combines evidence and a secret fill, and no check for HTML text in the streams | PARTIAL (no reason recorded, W2) |
| CLI Output streams | Pre-spawn failure has no run line | run-replay-command; run-log-wiring | COMPLIANT (compositional) |
| TUI Run folder | Success shows the folder | timeline-replay-screens | COMPLIANT |
| TUI Run folder | Failure shows the folder | timeline-replay-screens; render-app 80x24 blocked frame | COMPLIANT |
| TUI Run folder | No folder, no line | timeline-replay-screens | COMPLIANT |
| TUI Run folder | Pure rendering | render-app > is a pure function of state and size still uses the library screen with no run folder; the new 80x24 frame renders once | PARTIAL (no reason recorded, W2) |
| TUI Block message | F5 block | timeline-replay-screens > shows an F5 block with its vendor, status and support ID; render-app 80x24 frame (T1) | COMPLIANT |
| TUI Block message | Unknown vendor | timeline-replay-screens > shows a block of an unknown vendor… (message format matches block-prelude's `Blocked at … (HTTP n, vendor unknown)`) | COMPLIANT (compositional) |
| TUI Block message | Library stays usable | existing dismissal tests | COMPLIANT (compositional) |
| TUI Block message | No sensitive text | the screen prints the message it is given; the child reduces the URL (M32), and the e2e checks the same message for the token | PARTIAL (reason recorded) |
| SL Storage layout | Create | existing | COMPLIANT (unchanged) |
| SL Storage layout | Runs folder ignored by listing | library-runs-folder listing test (C2a, C2d, C2e) | COMPLIANT |
| SL Storage layout | Runs not created by the library | library-runs-folder create/rename/regenerate test (C2a, C2b) | COMPLIANT |
| SL Rename | Collision | existing | COMPLIANT (unchanged) |
| SL Rename | Same slug | existing | COMPLIANT (unchanged) |
| SL Rename | Runs carried by rename | file-system-recording-repository | COMPLIANT |
| SL Delete | Declined | existing | COMPLIANT (unchanged) |
| SL Delete | Confirmed | existing | COMPLIANT (unchanged) |
| SL Delete | Runs deleted with the recording | file-system-recording-repository | COMPLIANT |
| SL Delete | Windows file locks on delete | existing retry tests | COMPLIANT (unchanged) |
| SL Delete | Locked evidence file | same retry options | COMPLIANT (compositional) |
| SL Run folders are not recording data | Change browser keeps runs | library-runs-folder change-browser test (C2c, C2e, C2f) | COMPLIANT |
| SL Run folders are not recording data | Assign keeps runs | library-runs-folder assign/unassign test (C2c, C2e, C2f) | COMPLIANT |

**Compliance summary**: 103 of 109 scenarios are compliant, 6 are PARTIAL and none is untested. 21 of 27 requirements have every scenario compliant:
- replay-run-log: 10 of 12
- script-generation: 3 of 4
- replay: 4 of 4
- cli: 0 of 1
- tui: 0 of 2
- script-library: 4 of 4

### Previous findings
| ID | Status | Evidence |
|----|--------|----------|
| C1 | Resolved | P31, P32 killed; `run-log-wiring.ts` line 99 now covered (file 94.11% lines; only the defensive `catch` on line 79 is left) |
| C2 | Resolved | 4 scenarios covered by `library-runs-folder.test.ts`; C2a to C2f killed |
| C3 | Resolved | e2e byte-for-byte test; C3 killed |
| C4 | Resolved | each body-gate case has its own rig, plus the exact 1 MiB boundary; M13 killed |
| W1 | Resolved | P17 killed by a pure test and a service test |
| W2 | Resolved | P02 killed |
| W3 | Resolved | M12 killed by a signature 60 KiB in |
| W4 | Resolved | M21, M22 killed |
| W5 | Resolved | M26 killed |
| W6 | Resolved | UTF-8 decoding plus a planted-secret control; W6a killed, W6a-control survives as expected |
| W7 | Partly resolved | 7 of 13 PARTIAL scenarios are now compliant; 6 remain, 3 of them without a recorded reason (W2 below) |
| W8 | Resolved | replay spec "Folder creation fails" and "Log write fails" now match the code (empty variable, visible warnings) |
| W9 | Resolved | SECURITY.md, README and the run-log spec say only typed values of 4 or more characters are blanked (`MIN_REDACTED_LENGTH = 4` in `redact-values.ts`) |
| S1 | Skipped, sound | M07 and M35 are equivalent; kept as defence in depth |
| S2 | Done | `/slow-f5` makes the block land during the wait; M17 is still killed by the unit test |
| S3 | Done | design "Arming" row |
| S4 | Skipped, sound | squash merge drops the label. The stated premise ("pushed history") does not match the local remote-tracking ref (S6 below) |
| S5 | Skipped, sound | local-only window; the risk is low. It is recorded only in apply-progress (S5 below) |
| S6 | Done | SECURITY.md: "evidence capture runs no code in the page" |
| S7 | Done | Engram tasks and apply-progress say 40 |

### Correctness (Static Evidence)
The production code of phases 1 to 6 is unchanged by the remediation. The only production change is 599b7aa, analysed above. The static evidence of the previous report still holds: CDP-only evidence, main-frame block rule, caps, privacy reductions, retention and the composition wiring.

### Coherence (Design)
| Decision | Followed? | Notes |
|----------|-----------|-------|
| All decisions listed in the previous report | Yes | Unchanged code paths |
| Arming after `detection.idle()` | Yes | Now recorded in the design (S3) and protected (M21) |
| TUI failure line | Deviation recorded | Wrapping instead of truncation is recorded in apply-progress phase 7 and tasks 7.8. The design table has no TUI row, so nothing contradicts it |

### TDD Compliance
| Check | Result | Details |
|-------|--------|---------|
| TDD Evidence reported | Yes | apply-progress "Phase 7: verify remediation", mutation evidence table |
| All tasks have tests | Yes | 7.1 to 7.8 name test files; 7.9 and 7.10 are docs and records; 7.11 is the gate |
| RED confirmed (tests exist) | Yes | Every named test exists. For the test-gap tasks, RED means the named mutant survives before and fails after; reproduced for all of them |
| GREEN confirmed (tests pass) | Yes | All pass in the second `pnpm quality` run and in coverage |
| Triangulation adequate | Yes | Body gate both sides of 1 MiB; scan cap 60 KiB and over 64 KiB; retention at pure and service level; request URL with two inputs; TUI with F5, unknown vendor, long message and control characters |
| Safety Net for modified files | Yes | Modified test files keep their earlier tests green; the earlier replay-screen tests in `timeline-replay-screens.test.ts` and `render-app.test.ts` stay green |

**TDD Compliance**: 6/6 checks passed. One evidence row is inaccurate (S3).

### Test Layer Distribution (remediation only)
| Layer | Tests | Files | Tools |
|-------|-------|-------|-------|
| Unit | 14 | 7 | vitest (prelude modules, pure domain, render functions) |
| Integration | 6 | 3 | vitest, temp-dir fs (`library-runs-folder`, `run-log-wiring`), headless Patchright (`block-detection`) |
| E2E | 4 | 1 | built CLI on a temporary package root, loopback block site, headless |
| **Total** | **24** | **11** | |

### Changed File Coverage
| File | Line % | Branch % | Uncovered Lines | Rating |
|------|--------|----------|-----------------|--------|
| `src/tui/render/screens/replay-screen.ts` (599b7aa) | 100 | 100 | none | Excellent |
| `src/composition/run-log-wiring.ts` (now exercised by cancel) | 94.11 | 100 | 79 (defensive `catch`) | Acceptable |

### Assertion Quality
| File | Line | Assertion | Issue | Severity |
|------|------|-----------|-------|----------|
| `tests/integration/composition/run-log-wiring.test.ts` | 253 | `readdirSync(folder).filter(page-*)` equals `[]` | Cannot fail in this harness: only the child writes evidence, and the fake child writes no files. The "writes no evidence" part of the title is proved by the child-side abort test (M26), not here | WARNING |
| `tests/unit/tui/timeline-replay-screens.test.ts` | 374 | body contains the ID, has no `…`, length ≤ 14 | Passes without the wrap (T1 survives it): truncation happens in `box`, not in the screen. Only the render-app frame test kills T1 | SUGGESTION (S2) |
| `tests/e2e/cli-replay-run-log.test.ts` | 179 | planted secret found by `allTextUnder` | Oracle control for a test helper; it calls no production code, by design. Accepted: W6a and W6a-control show the on-disk check now fails when a secret is present | none |

**Assertion quality**: 0 CRITICAL, 1 WARNING

### Quality Metrics
**Linter**: No errors (`lint:strict`, max-warnings 0)
**Type Checker**: No errors (node, in-page, tests)

### AGENTS.md compliance (remediation diff)
- SDD: phase 7 is in `tasks.md`, and the production deviation is recorded in apply-progress.
- Architecture: one production file, `src/tui/render/screens/replay-screen.ts`, which imports only TUI render modules and the shared kernel. depcruise is clean with its config unchanged.
- Lint limits hold; the test files stay well under 800 lines.
- Tests stay headless: no `headless: false` in the diff.
- Real profiles and `recordings/`: no test touches either. The new tests use `mkdtemp` or the scratch root.
- Commits: Conventional Commits (`test:`, `fix:`, `docs:`) with no AI attribution and no `Co-Authored-By`. The branch is `feat/runlog-verify-fixes`, not `main`.
- Versioning: `package.json` stays 0.3.0, above origin/main 0.2.0, so the pending minor release covers the `fix:`.
- One naming deviation: S4.

### Issues Found
**CRITICAL**: None.

**WARNING**:
- W1: The 599b7aa wrap has no cap, and it wraps every line of the message, not only the first.
  - Effect on engine errors: a Patchright error carries its call log in `message` (`formatCallLog` in patchright-core appends `\nCall log:\n…`). In a probe at 80x24, a 12-line call log took 13 rows and left 3 step rows; before the fix it took 1 row.
  - Inconsistent with the other outputs: the CLI `✖` line (`format-result.ts` `firstLine`) and `run.json` (`buildError` `firstLine`) both show only the first line.
  - Text longer than the body: for example a block on a 2 KB path takes every row, so no step rows remain, and the tail with the support ID is clipped by `box` without an ellipsis.
  - The frame stays 24 x 80 in every case, and no spec scenario is broken, so this is a UX issue, not a layout break.
  - Suggested fix: wrap only `firstLine(errorMessage)` (block messages are a single line) and cap the rows, ending the last row with `…`. No test covers a multi-line error on the replay screen.
- W2: 6 scenarios remain PARTIAL. Reasons are recorded for 3 of them ("Documented", "Typed values in no marker", TUI "No sensitive text"), and those reasons are sound. The other 3 have no recorded reason, and each needs one cheap assertion:
  - RRL "Evidence never printed": assert that the blocked e2e run's stdout and stderr lack the F5 page text and `<html`.
  - CLI "No evidence content or typed values": add a failing recording with a secret fill and evidence, or extend the blocked one.
  - TUI "Pure rendering": render the 80x24 blocked state twice.
- W3: the cancel test's `page-*` check cannot fail in the fake-child harness (Assertion Quality). The scenario is still covered compositionally by the M26 test.

**SUGGESTION**:
- S1: T3 survives because no test pins the replay screen's step-row budget. This predates the fix but matters more now, since the budget depends on the failure's height. Assert the exact number of step rows with and without a wrapped failure.
- S2: the screen-level "wraps a long block message" test should assert that every body line fits `context.width`, so it fails without the wrap.
- S3: the apply-progress W6 row names the mutant "`describeStep` appends the fill value". That mutant is killed by the stdout/stderr assertion (line 213), which never used latin1, and `run.json` blanks the 13-character value anyway. The mutant that proves the UTF-8 fix is a leak into `run.json` only (W6a, killed at line 211; it survives with latin1). Correct the row.
- S4: the outermost `describe` of `library-runs-folder.test.ts` ("library service and the runs folder") is not named after the module under test. AGENTS.md asks for that, and its siblings use `FileSystemRecordingRepository` or a `src/…` path.
- S5: the run-dir TOCTOU window (previous S5) is recorded only in apply-progress. Add a line to the design's "Child files" row or to SECURITY.md so it stays visible after the archive.
- S6: the S4 skip says the history was pushed, but the local remote-tracking ref shows 5c94470 is not on `origin/feat/certificate-vault`. The skip still stands, because squash merge drops the label.
- S7: the `evidence-capture.test.ts` real-browser screenshot test failed once under concurrent load (no `page-1.png` after 71 ms) and passed in isolation and in the second full run. It is load-sensitive; worth watching in CI.

### Verdict
PASS WITH WARNINGS
- C1 to C4 and W1 to W9 of the previous run are resolved, except that W7 is partly open (now W2).
- All 9 previously surviving mutants are killed by the new tests, and so are the new C2, C3 and W6 mutants.
- The 599b7aa fix is correct and shows an F5 block with its support ID whole at 80 columns. Its wrap is unbounded and covers multi-line engine errors (W1).
- Gates: the second `pnpm quality`, `pnpm test:coverage` and `pnpm build` exit 0. The first `pnpm quality` failed once on a load-sensitive test outside the remediation; an isolated re-run of it passed.

## Post-verify remediation

The verdict above (PASS WITH WARNINGS, 0 CRITICAL) was followed by four commits that address the warnings and suggestions. They were not re-verified by a new run; the gates recorded above are the last gate evidence.

- `7bb0b4d` caps the replay failure to its first line and a few rows (W1; `src/tui/render/failure-lines.ts`).
- `64ca1b5` pins the replay step rows, bounds the screenshot wait and drops a vacuous check (W3, S1, S2).
- `6a4c253` closes the re-verify findings in the docs (`SECURITY.md`, design, tasks, apply-progress).
- `4663fce` corrects the pure rendering note in the apply progress.

S6 and S7 are notes about the remote and CI and are not code changes.
