# Verification report: PR #22 (feat/certificate-vault)

- Verified head: 9882b76 (snapshot of the worktree at that commit, used for every probe and test run).
- The branch moved on to 1f7c939 and then 707587b while the verification ran. In 9882b76..707587b the only verified-area file that changed is `src/shared/domain/describe-step.ts`, which is outside both changes.
- Snapshot: /private/tmp/claude-501/s/800133669248/scratchpad/hisv-reverify6/src. The worktree was never written to.
- Evidence: logs in /private/tmp/claude-501/s/800133669248/scratchpad/hisv-reverify6/logs, probe results in /private/tmp/claude-501/s/800133669248/scratchpad/hisv-reverify6/results.
- Evidence revision (sha256 of commit id, logs and results): 36499435c01f53fe443aaebcc6c5d6d164b0ae8218afc5bee69cbe9801cb57cb.
- Full gates (`pnpm quality`, `pnpm test:coverage`, full `pnpm test`, `pnpm build`): deferred to CI on the owner's instruction. CI has no completed test run at 9882b76 or later:
  - 47521750825 (9882b76) was cancelled.
  - 47521800938 (1f7c939) was cancelled. Its Quality job passed: typecheck, ESLint, Prettier, knip, dependency-cruiser, commitlint, audit.
  - 47523587016 (707587b) was still in progress when this report was written.
- Native validator `gentle-ai sdd-verify-validate`: unavailable. The report is persisted without it, as in round 5.
- Rules held: every test run was headless with `BROWSER_RECORDER_SCRATCH_SWEPT=1` and `BROWSER_RECORDER_HEADLESS=1`. No real profile, OS keystore or `recordings/` was read.

---

## Change 1: human-input-simulation (round 6 re-verify)

```yaml
schema: gentle-ai.verify-result/v1
change: human-input-simulation
head: 9882b76
verdict: PASS WITH WARNINGS
critical: 0
warning: 2
suggestion: 3
requirements: { total: 16, compliant: 16 }
scenarios: { total: 96, compliant_local: 96, failing: 0 }
gates: deferred-to-ci
validator: unavailable
```

### Completeness

- Tasks: every task in Phases 0-13 is ticked except **13.12 Gate**. It is unchecked, with the note "left to CI on the owner's instruction" (tasks.md:176).
- Round-6 commits checked: 07e663a 499b76b a9923a1 fd0963b b69670a 6718dea 7866718 71382e5 050cac7. All are Conventional Commits with no attribution.
- Every task that names code matches what the code does.

### Build and tests (targeted only; full gates deferred to CI)

Every run below exited 0.

| Run | Files / tests |
|---|---|
| Unit `tests/unit/script-generation` | 16 / 397 |
| Integration, HIS batch 1 | 6 tests |
| Integration, HIS batch 2 | 64 tests |
| Integration: replay-runner-debug, line-break, lead-bounds | 18 tests |
| Integration: pointer, strictness, wheel-rtl, busy-wheel, wheel-release | 28 tests |
| Integration: generated-script, input-protocol-pins, scroll-runtime, plus e2e record-replay-roundtrip | 42 tests |
| CPU stress (10 busy loops, load about 12): wheel-compressed, wheel-ticks, plain-drag | 6 / 6 |

- ESLint on every touched TS file: clean.
- dependency-cruiser on `src`: no violations (383 modules).

### Round-5 FAIL items: closure

| Item | Fix | Proof |
|---|---|---|
| C8: a failure in the leftover of a cut lead was ignored, then the step armed and acted | input-prelude.ts: `rethrowLeftover` (lines 26-29, awaited at line 66). The leftover resolves to the failure it met. `perform` awaits it before `steps.perform`. | Unit probe, all 4 kinds: `cut@125, FAIL@300, perform:rejected:blocked`, with no arm and no action (round 5 armed and acted). Real runtime, click: 30/30 runs raised, 0 strict calls after the failure, 0 page press events. Real runtime, drag: 38/42 runs raised with 0 actions after the failure. In the other 4 the probe trigger never fired (a plain `dragTo` uses no patched `mouse.move`), so they are not evidence either way. The failure landed at 496-517 ms; `at()` returned at 412-420 ms. |
| C9: a field that submits itself on its last key failed the step | Decision 23. typing-prelude.ts:127-145 keeps a per-lead `hasTypedAll` record. `finish` calls a guarded `count()` before and after a bounded `inputValue`. | Fill of `123456` at 2500 ms, next goto at 3000 ms, both modes. Variants: nav, form submit, remove, async remove, keydown removal, iframe that navigates, iframe removed: 28/28 runs exit 0 with markers +0..+2 ms. The `early` variant (field removed after 3 characters) fails 4/4 with `::error 2 "locator.fill: Timeout 30000ms exceeded."`, as decision 23 requires. |
| C10: a recorded fill's last key stayed down | Decision 24. typing-prelude.ts:12 `KEY_RELEASE_MS = 50`; line 67 `keyTimeoutMs = max(boundedMs(KEY_TIMEOUT_MS, deadline, now), holdMs + KEY_RELEASE_MS)`. | Gaps 3000, 900 and 500 ms: 12/12 keydowns with matching keyups, exact value, markers +0..+2 ms. Gap 330 ms: instant fill, as specified. Busy page (a 150 ms task every 200 ms): no key left down in any run. In 2 of 6 runs 6 keys were typed and the closing fill finished the value, with markers +0..+2 ms. |

- Round-5 W17, W18, W19 and S12-S20 are fixed.
- S19 is kept, with proof.
- S20 was fixed by dbafeac (ci-portability).

### Spec compliance matrix

| Requirement (HIS capability) | Scenarios | Status |
|---|---|---|
| Pointer approach before pointer actions | 6 | Compliant |
| Per-page pointer position | 5 | Compliant |
| Targets inside iframes | 2 | Compliant |
| Moving or covered targets | 5 | Compliant |
| Wheel scroll | 10 | Compliant |
| Key-by-key typing | 12 | Compliant |
| Recorded-mode budget | 11 | Compliant |
| Human mode adds natural duration | 2 | Compliant |
| Determinism under seed | 4 | Compliant |
| No page-world code and no new dependency | 5 | Compliant |
| script-generation delta, 6 requirements | 34 | Compliant |

- The 12 scenarios added in round 6 all have tests that exercise real behavior in a headless browser:
  - Scroller that starts below zero
  - Field that submits itself on its last key: `tests/integration/script-generation/human-input-self-submitting-field.test.ts`
  - Field gone before typing ended
  - Debug log cleared
  - Line break by kind of field
  - Rest of a cut lead
  - Failure during the rest of a cut lead: `tests/integration/script-generation/human-input-leftover-failure.test.ts`
  - The 5 arming scenarios of "Only navigating actions arm the navigation log"
- That MODIFIED block matches the main spec header and keeps every main scenario.

### Correctness and design coherence

- The design constants table matches every prelude constant (checked by script).
- Design decision 23's text matches the code: a count that fails counts as 1, and the strict `fill` stays for any typing that did not finish.
- Decision 24's constant name and value match the code. Its wording understates the bound (S21).
- Decisions 11 and 21, as edited by ci-portability-fixes, match the code.

### AGENTS.md rules on touched code

- Every source file is at most 300 lines: input-prelude.ts 194, typing-prelude.ts 149, wheel-prelude.ts 268, wheel-probe-prelude.ts 166.
- ESLint enforces the 40-line function limit and boolean naming, and it passes.
- No `console` in `src/`.
- Layering is clean.

### TDD compliance (Strict TDD)

- The apply-progress Phase 13 table has Safety Net, RED, GREEN, Triangulate and Refactor columns for every round-6 task.
- Every RED cites a test that exists and fails without the fix.
- Assertion quality:
  - Tests check page events, markers and field values, not implementation details.
  - No tautologies and no CSS-class assertions were found.
- Test layers: unit (prelude harness), integration (headless Patchright and the fixture server) and e2e (round trip).

### Issues

**CRITICAL**: none.

**WARNING**

- **W20: gate not closed.** tasks.md:176 leaves task 13.12 unchecked, and no CI test run has completed at 9882b76 or later. The change cannot be archived until CI is green on the final head and 13.12 is ticked.
- **W21: a popup that closes itself on its last key fails the step.** typing-prelude.ts:127-145. When a popup's field calls `window.close()` on its 6th character, every key goes in, then `locator.count()` and `inputValue` reject with "Target page, context or browser has been closed". `count().catch(() => 1)` reads that as "still present", so the strict `fill` runs and the step fails in both modes with `::error 4 "locator.fill: Target page, context or browser has been closed"`. A plain Patchright `fill` on the same page passes 5/5 in 7 ms. Decision 23 covers a removed field and a navigation, not a closed page, so this needs an owner decision. One option is to treat a closed page after `hasTypedAll` as gone.

**SUGGESTION**

- **S21: decision 24 understates the overrun.** design.md:57 and apply-progress line 297 say the last key ends "a few milliseconds past the lead's deadline at most". A key that starts just before the deadline gets hold + 50 ms, which is up to about 140 ms with the longest holds (typing-prelude.ts:67). The plan still stops waiting at the offset (decision 19), so no marker moves. Only the wording is off.
- **S22: test file length.** tests/unit/script-generation/input-prelude.test.ts is 802 raw lines after the merge. ESLint counts code lines only and passes, but the file is at the 800-line test limit.
- **S23: missing offset assertion.** The navigate variants in tests/integration/script-generation/human-input-self-submitting-field.test.ts do not check the next step's offset. The probe showed +0..+2 ms, but no test pins it.

### Verdict: PASS WITH WARNINGS

C8, C9 and C10 are closed, with proof from the real runtime. The change can be archived once CI is green and 13.12 is ticked. W21 needs an owner decision.

---

## Change 2: ci-portability-fixes

```yaml
schema: gentle-ai.verify-result/v1
change: ci-portability-fixes
head: 9882b76
verdict: PASS WITH WARNINGS
critical: 0
warning: 3
suggestion: 5
requirements: { total: 2, compliant: 2 }
scenarios: { total: 5, compliant_local: 5, failing: 0 }
gates: deferred-to-ci
validator: unavailable
design: none (the change edits HIS design decisions 11 and 21, the constants table and a note)
```

### Completeness

- Tasks 0-14 are all ticked: F1-F7, A5-1 to A5-3, D11, S14, S15, S16, S20.
- Commits checked: 948f092 5234c10 6bc8eb5 7a748ef 96de4b4 dbafeac 4cd1167 accbf8c e195dbd a42ee10 0cd7d5a f5b8563 676979d 5404ec5. All are Conventional Commits with no attribution.
- The change folder has only `proposal.md`, `specs/` and `tasks.md`. Its apply-progress exists only in Engram (#1834).

### Build and tests (targeted only; full gates deferred to CI)

Every run below exited 0.

| Run | Files / tests |
|---|---|
| Unit, ci batch | 5 / 57 |
| Integration, ci batch 1 | 14 tests |
| Integration, ci batch 2 | 59 tests |
| Integration, ci batch 3 | 23 tests |
| F6 vanishing-target late-tick test, 6 loops | 6 / 6 |
| CPU stress (wheel-compressed, wheel-ticks, plain-drag) | 6 / 6 |

- Local reproductions of the CI failures (fixture `pageDelayMs`, CPU stress) pass.
- Test support changes look right:
  - stop-process.ts: force kill, then poll for up to 5 s.
  - remove-dir.ts: `maxRetries` 10.
  - aia-server.ts: binds port 29391, retries `EADDRINUSE` for up to 60 s, then fails naming the port, the e2e file and the cause.

### Spec compliance matrix

| Requirement | Scenario | Status | Evidence |
|---|---|---|---|
| Exact certificate origins (script-library) | Wildcard origin typed in the origins field | Compliant | certificate-assignment.ts:31 rejects any `*` in the parsed hostname. URL parsing means `%2A` and the fullwidth asterisk are caught too. |
| Exact certificate origins (script-library) | Wildcard origin in a stored assignment | Compliant | normalize-assignment.ts reports "is not an exact https origin." |
| Wheel position reached by a late tick (HIS) | Last tick lands after the settle and the page removes the list | Compliant, with a residual race (W1) | wheel-prelude.ts:170-173, 186, 257. The test passed 6/6 loops and under CPU stress. |
| Wheel position reached by a late tick (HIS) | List removed while the last tick was on its way | Compliant | wheel-probe-prelude.ts:149 answers false for a detached target, so the strict `scrollTo` runs. |
| Wheel position reached by a late tick (HIS) | List at the end of its extent | Compliant | `hasRoom` is false at the end of the extent, so the strict `scrollTo` runs. |

### Correctness

- **F6** (`isLanding` → `landingAt` → short-bound `scrollWithin`): correct, apart from W1.
- **dbafeac (S20)**: a plain drag's `rest` is bounded by the next offset minus `CARRY_END_MARGIN_MS` (input-prelude.ts:116-121), and markers stay on time under stress.
- **Wheel approach** (`WHEEL_APPROACH_PLAN_MS` 5, `WHEEL_APPROACH_LATE_MS` 25, `WHEEL_APPROACH_READ_MS` removed, `visible` passed through to glide): matches the constants table.
- **Certificate inspector**: accepts DER, a `Uint8Array` view, PEM, CRLF PEM and PEM bytes. It rejects trailing NUL bytes, two blocks and DER+DER.

### AGENTS.md rules on touched code

- Every source file is at most 300 lines, and ESLint passes on every touched file.
- No `console` in `src/`.
- dependency-cruiser is clean.
- The certificate change stays inside `shared/domain`, `script-library/application` and `server-trust/adapters`.

### TDD compliance (Strict TDD)

- Engram #1834 records RED and GREEN for every task, but has no Safety Net or Triangulate column (W2).
- Assertion quality: tests check exit codes, markers and positions in a headless browser. No tautologies were found.

### Issues

**CRITICAL**: none.

**WARNING**

- **W1: residual F6 race.** wheel-probe-prelude.ts:149 and wheel-prelude.ts:170-173, 186, 257.
  - `isLanding` runs one round trip after the settle's last read.
  - Suppose the late tick lands, and the page removes the list, inside that gap. `canWheelTargetMoveOn` then answers false (`!target?.isConnected`), although `readWheelPosition` keeps `lastSeen` equal to the goal.
  - `landingAt` stays null and `wasReached` is false. `finish` runs the strict `scrollTo`, which waits the element timeout and fails the step, against the first F6 scenario.
  - Probe, driving the probe functions in a real headless browser: `{"settledAt":[0,150],"canMoveBefore":true,"canMoveAfter":false,"lastSeen":[0,250]}`.
  - The probe removed the list by hand between the two calls. A natural run needs the tick to land within one round trip, and the scenario test passed 6/6 under stress. That is why this is a WARNING, not a CRITICAL. A CI flake on that test would make it one.
  - Fix direction: treat a target that is no longer connected, and whose `lastSeen` equals the expected point, as landed.
- **W2: incomplete TDD evidence.** There is no Safety Net or Triangulate column (Engram #1834), and the change folder has no `apply-progress.md`, against the Strict TDD evidence rule.
- **W3: CI not yet green.** The macOS and Windows fixes are not yet proven on those runners: no CI test run has completed at 9882b76 or later. They pass locally on macOS (pageDelayMs, CPU stress), but the Windows paths (stop-process polling, remove-dir retries, AIA port binding) need CI.

**SUGGESTION**

- **S1: inspector rejects some PEM inputs.** node-x509-certificate-inspector.ts:7-24 (`PEM_BLOCK`, `isSinglePem`, `isWhole`) returns null for PEM with RFC 7468 explanatory text, OpenSSL bag attributes or a UTF-8 BOM. The server-trust spec (line 82) says DER and PEM responses "MUST be accepted". Some AIA responders and hand-made files carry such headers.
- **S2: misleading TUI message.** certificate-picker.ts:19 maps `invalid-origin` to "An origin is not a valid URL." A wildcard origin is a valid URL. Suggest "An origin is not an exact https origin." to match normalize-assignment.ts.
- **S3: decision 22 omits a bound.** design.md:55 does not record that the plain-drag `rest` is also bounded by the next offset (input-prelude.ts:116-121, from dbafeac).
- **S4: `WHEEL_APPROACH_LATE_MS` is locally calibrated.** wheel-plan-prelude.ts:29 sets 25. Rig probe over 151 windows (150-900 ms, step 5): with lateness 0 or 25, no window moves the pointer without a tick. With lateness 40, 3 windows do; with 60, 7; with 100, 15 (goals of 217 px and 900 px). The spec allows this skip, but a slower runner may hit it.
- **S5: archive order.** The delta adds a requirement to the `human-input-simulation` capability, which exists in `openspec/specs/` only after HIS is archived. Archive human-input-simulation first.

### Verdict: PASS WITH WARNINGS

No CRITICAL findings. The change can be archived after HIS, once CI is green on the final head. W1 is cheap to close.

## Post-verify state

Added at archive time. The findings above describe the state at verification time (head 9882b76).

- Fixed afterwards: human-input Phase 14 (remediation round 7) closed W21 and S21-S23. These fixes were not re-verified by an independent verifier; the owner capped the review loop at 0 CRITICAL to stay inside the plan limit.
- CI at 2da51f5: the macOS and Windows test jobs passed and Linux failed only on a wall-clock redaction test, replaced in 928f249. Final confirmation happens on the archive head.
- Open follow-ups:
  - The 1000 ms wall-clock guards in the multi-pattern-matcher, url-spans and gram-index tests, and the `< 40 ms` bound in `script-prelude.test.ts`, are known flaky on loaded runners.
