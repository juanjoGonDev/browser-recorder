```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:19567b2b1395c1fe1a9b6c5c13859e8ff77210a7f797ddcccaed3d1397438dbf
verdict: pass
blockers: 0
critical_findings: 0
requirements: 4/4
scenarios: 21/21
test_command: pnpm quality
test_exit_code: 0
test_output_hash: sha256:89f0f6e8fc3c7ab0d2968e785a1acf82c57258bd2a359b97e24705f0d69d2228
build_command: pnpm build
build_exit_code: 0
build_output_hash: sha256:bcebc14d7b5ee66f59a59500ff2324c2ad4c5e6427c5c435e986011b71377c89
```

## Verification Report (re-verify after remediation)

**Change**: page-initiated-navigations
**Version**: delta specs: recording-capture (MODIFIED x2), script-library (ADDED x1), script-generation (ADDED x1, new in Phase 10)
**Mode**: Strict TDD
**Candidate**: commit c362184 (remediation commits 6e9bac6, 243e34e, f3ac749, c362184 on top of 5980c72). Later commits on `feat/certificate-vault` (76f7333, fef25bb, bf46413) do not touch this change's files.
**Isolation**: detached worktree at c362184, created with `git worktree add --detach`, installed with `pnpm install --frozen-lockfile --offline` (exit 0). All gates, mutation probes and the replay simulation ran there. The worktree was removed with `git worktree remove --force` and is gone.
**Evidence revision**: sha256 of `c362184 commit id + quality log + coverage log + build log`.
**Persistence**: the validator is unavailable (gentle-ai 3.7.0 has no `sdd-verify-validate` command). The report is persisted because the orchestrator explicitly asked for it, as in the previous run. The envelope counts were checked by hand against the specs: 4 requirements, 21 scenarios.

### Previous run (5980c72, FAIL)
1 CRITICAL, 3 WARNING, 9 SUGGESTION. C1: an integration test asserted only `BROWSER_RECORDER_HEADLESS === '1'` and called no production code. W1: the flagged push/replace case used a same-URL fixture that could not tell the two rules apart. W2: no Safety Net column in the TDD table. W3: scroll and hover re-armed the replay navigation log, so a late `wait-for-url` timed out. S1 to S9: tracker staleness and naming (S1, S2, S9), README wording (S3), a stale scenario title (S4), the task count and a commit type in apply-progress (S5), a design sentence on reloads (S6), `hasActedSince` edge tests (S7), and an unreachable guard (S8). Gates passed, and 29 of 34 mutation probes were killed.

### Remediation status
| Finding | Status | Evidence |
|---------|--------|----------|
| C1 env-variable test | Resolved | Test removed from `page-initiated-navigation.test.ts` (6 tests remain, all of them drive a real headless Chromium). Task 6.3 is reworded. No test in the change asserts the environment variable. |
| W1 push/replace coverage | Resolved | `classify-navigation.test.ts > keeps a flagged push/replace to a different URL time-based, as a goto`. Mutant M8 (flag applied to push and replace) is KILLED with 2 failures. |
| W2 Safety Net column | Open (carried) | Documented in apply-progress ("Safety Net note"). The Phase 10 table also has no Safety Net column. |
| W3 passive steps re-arm | Resolved (R5) | See "R5 fix" below. |
| S3 README fallback and wording | Resolved | README describes the time-window fallback and says "since the page's previous navigation". `navigation-docs.test.ts` pins both. |
| S4 stale scenario title | Resolved | Renamed to "Cross-origin hop stays its own step". The 302 wording is added. |
| S5 task count, commit type | Resolved | apply-progress shows 45 of 45 (38 + 7) and notes that 6c76531 is `feat:` with tests only. |
| S6 design reload sentence | Resolved | design.md Interfaces now matches the code: a page-initiated `reload` counts as the same URL. |
| S7 `hasActedSince` edges | Resolved | Five new cases. Mutants M9 (`>=`), M10 (null-action guard) and M11 (null-navigation guard) are all KILLED. |
| S8 unreachable guard | Resolved | `isSameOriginWait` now takes typed waits, and `coalesce-events.ts` has 100% line and branch coverage. M12 and M13 are KILLED. |
| S1, S2, S9 | Accepted follow-ups | Recorded in apply-progress as out of scope. |

### Completeness
| Metric | Value |
|--------|-------|
| Tasks total | 45 (P0-P9: 38, P10: 7) |
| Tasks complete | 45 |
| Tasks incomplete | 0 |

### Build & Tests Execution
**Build**: Passed (`pnpm build`, exit 0). `package.json` version is still 0.3.0.

**Tests**: 3472 passed / 0 failed / 7 skipped (310 files passed, 2 skipped)
```text
pnpm quality -> exit 0
  typecheck (node, in-page, tests) ok
  lint:strict (eslint --max-warnings 0) ok
  format:check: All matched files use Prettier code style
  deadcode (knip) ok
  deps:check: no violations (src+scripts 337 modules/1026 deps; tests 697 modules/2800 deps)
  test: Test Files 310 passed | 2 skipped (312); Tests 3472 passed | 7 skipped (3479)
pnpm test:coverage -> exit 0 (same counts; thresholds hold)
pnpm build -> exit 0
```
Environment notes (not caused by this change):
- A worktree whose folder is named `verify-pin` fails `tests/integration/composition/production-services.test.ts > resolves the package and the tool-owned data folder from the module`. That test (from ca99bc3, before this change) asserts that the package folder is named `browser-recorder`. The worktree was moved to `verify-pin/browser-recorder`, and that run is the one reported above.
- The first `pnpm test:coverage` run happened while the load average was about 22, because another agent was running suites at the same time. Three timing-sensitive tests in files this change does not touch failed: the server-trust issuer fetcher DER body, the eslint-rules 60 s timeout, and the human-delay seed gap. In isolation those three files passed (77/77), and the coverage rerun exited 0.

**Coverage**: 98.19% statements / 94.89% branches / 98.21% functions / 98.97% lines. Thresholds hold.

### Spec Compliance Matrix
| Requirement | Scenario | Test | Result |
|-------------|----------|------|--------|
| Navigation fidelity | Reload | `classify-navigation.test.ts > keeps a reload as reload`; `page-initiated-navigation.test.ts > records reload for a reload the browser started` | COMPLIANT |
| Navigation fidelity | Back and forward | `classify-navigation.test.ts > records go-forward one entry forward, with no wait-for-url beside it`; `> keeps go-back for a flagged back_forward/traverse` | COMPLIANT |
| Navigation fidelity | Action-triggered navigation without a page signal | `classify-navigation.test.ts > waits for the URL when a click is followed by a navigation within 1000 ms`; `> is a goto`; redirect-window cases | COMPLIANT |
| Navigation fidelity | Form auto-submitted late | `classify-navigation.test.ts > waits for the URL 2.5 s after the previous navigation`; `session-timeline.test.ts` flag case; `page-initiated-navigation.test.ts > records wait-for-url for a POST the page submitted 2 s after loading` | COMPLIANT |
| Navigation fidelity | Redirect page-initiated at 3.7 s | `classify-navigation.test.ts > waits for the URL 10 s after the previous navigation`; `page-initiated-navigation.test.ts > records wait-for-url for a script redirect 3 s after loading` | COMPLIANT |
| Navigation fidelity | Self-reload without an action | `classify-navigation.test.ts > drops a reload when no action came since the page loaded`; `> does not count an action at the very moment of the navigation`; `page-initiated-navigation.test.ts > records no step for a self-reload nobody asked for` | COMPLIANT |
| Navigation fidelity | Click followed by a script reload | `classify-navigation.test.ts > waits for the URL of a reload after an action`; `> counts an action one millisecond after the navigation`; `session-timeline.test.ts > waits for the URL of a reload the click caused` | COMPLIANT |
| Navigation fidelity | Typed URL | `classify-navigation.test.ts > records a typed URL 5 s after the previous navigation as goto`; `navigation-tracker.test.ts > does not flag a start nobody requested`; `page-initiated-navigation.test.ts > records goto for a navigation the browser started` | COMPLIANT |
| Navigation fidelity | Cancelled request does not carry over | `navigation-tracker.test.ts > does not carry a cancelled request over to a later start for its URL`; `> does not pair a request with a start for another URL, and clears it` | COMPLIANT (S1 follow-up) |
| Navigation fidelity | New tab, window or download request does not count | `navigation-tracker.test.ts > ignores a newTab / newWindow / download request` | COMPLIANT |
| Navigation fidelity | Same-document navigation stays time-based | `classify-navigation.test.ts > keeps a flagged push/replace to a different URL time-based, as a goto`; `> changes nothing for a push/replace/unknown` | COMPLIANT (W1 resolved, M8 killed) |
| Coalescing | Typing | `coalesce-events.test.ts > merges typing into one fill with the last value and the last offset` | COMPLIANT |
| Coalescing | Interleaved target | `coalesce-events.test.ts > keeps three fills when the target alternates` | COMPLIANT |
| Coalescing | Hover on the acted-on element | `coalesce-events.test.ts > drops a hover right before a click / double click / check / fill / select on the same target` | COMPLIANT |
| Coalescing | Page-initiated chain keeps intermediate origins | `session-timeline.test.ts > keeps one wait-for-url per origin of a page-initiated chain after a click`; `coalesce-events.test.ts > keeps the origins of a chain that returns to an earlier one`; `derive-certificate-origins.test.ts > lists each origin of a login chain once, in first-seen order` | COMPLIANT |
| Certificate origin derivation sees every navigated origin | Intermediate hops of a login chain | `derive-certificate-origins.test.ts > lists each origin of a login chain once, in first-seen order` | COMPLIANT |
| Certificate origin derivation sees every navigated origin | Cross-origin hop stays its own step | same test (http hop ignored); `coalesce-events.test.ts > merges one origin run inside a chain and keeps the other origins`; `navigation-tracker.test.ts > keeps the flag when a redirect commits another URL than the requested one` (only the committed URL is reported) | COMPLIANT |
| Certificate origin derivation sees every navigated origin | Recordings without hop data | `derive-certificate-origins.test.ts > lists https origins of the start url and navigations, first seen first`; `> reads wait-for-url events and drops the default port` | COMPLIANT |
| Only navigating actions arm the navigation log | Scroll between a click and a late wait-for-url | `generate-script.test.ts > marks scroll and hover as passive so they never re-arm the navigation log`; `settle-prelude.test.ts > does not re-arm on a passive step, so a late hop already committed still resolves`; `> keeps the arm of the last navigating step across several passive steps` | COMPLIANT (fails without the fix: M1, M3, M4) |
| Only navigating actions arm the navigation log | Hover between a click and a late wait-for-url | the same three tests (hover at offset 200) | COMPLIANT (fails without the fix: M2, M3, M4) |
| Only navigating actions arm the navigation log | A click still arms | `settle-prelude.test.ts > still re-arms on a step that is neither passive nor a follow-up`; `> never lets a navigation older than the action satisfy the wait` (full message naming step 4); `generate-script.test.ts` goldens (click `rt.at(900)` stays plain) | COMPLIANT (preservation scenario; kills over-broad mutants M5, M6, M7) |

**Compliance summary**: 21/21 scenarios have a passing covering test.

### R5 fix (scroll and hover no longer arm)
- Scope: `render-step.ts` `PASSIVE_KINDS = {scroll, hover}` and `isPassive`. `generate-script.ts` `renderWait` emits `rt.at(n, { isFollowUp: true })` for follow-ups, `rt.at(n, { isPassive: true })` for passive steps and `rt.at(n)` otherwise. The runtime `at` arms only when the step is neither a follow-up nor passive. The follow-up and passive sets do not overlap. Only `scroll` and `hover` skip the arm. This mirrors the recording side, where `session-timeline.ts` `PASSIVE_KINDS = {hover, scroll}` keeps them from counting as actions.
- The new tests fail without the fix: with `src/script-generation/domain/` at 243e34e, the R5 tests fail (8 of 73 in `generate-script.test.ts` and `settle-prelude.test.ts`). That covers the passive-generation test, the 5 goldens, and both passive-runtime tests.
- Goldens: 5 files, 18 lines changed in total. Each file changes the `at` signature and the arm line (2 lines per file), plus exactly one `rt.at(n, { isPassive: true })` per hover or scroll step. That is 6 step lines in total: basic, brave-managed and legacy-emulated have hover at 400 and scroll at 4000; hostile has scroll at 400; multi-tab has scroll at 4500. Every hover or scroll step in every golden carries the flag, and no other step line changed.
- Existing recordings: `launchReplay` (`src/composition/launch-replay.ts:96`) always calls `library.regenerateScript(slug)` first, and that rewrites `script.mjs` from `recording.json`. Each script also embeds its own runtime, so an older script (plain `rt.at(n)`) keeps its old runtime. A plain `rt.at(n)` call under the new runtime defaults `isPassive` to false and arms as before. No production code parses `rt.at` calls (the step offsets come from the recording events). `schemaVersion` is unchanged.

### Mutation probes (in the pinned worktree; each source restored, tree clean afterwards)
| ID | Mutation | Result |
|----|----------|--------|
| M1 | scroll arms again (removed from `PASSIVE_KINDS`) | KILLED: 6 failed (passive generation test + 5 goldens) |
| M2 | hover arms again (removed from `PASSIVE_KINDS`) | KILLED: 4 failed (passive generation test + 3 goldens with a hover) |
| M3 | runtime ignores `isPassive` | KILLED: 7 failed (2 passive runtime tests + 5 goldens) |
| M4 | generator never emits `isPassive` | KILLED: 6 failed |
| M5 | over-broad: `click` passive | KILLED: 4 goldens only (see N1) |
| M6 | over-broad: `press` passive | KILLED: 4 failed (passive generation test + 3 goldens) |
| M7 | over-broad: runtime never arms | KILLED: 7 failed (includes "still re-arms" and "never lets a navigation older...") |
| M8 | W1: flag applied to push/replace | KILLED: 2 failed |
| M9 | S7: `>=` in `hasActedSince` | KILLED: 2 failed |
| M10 | S7: null-action guard removed | KILLED: 1 failed |
| M11 | S7: null-navigation guard removed | KILLED: 1 failed |
| M12 | R4: same-origin check always true | KILLED: 8 failed |
| M13 | R4: wait-for-url falls through to the target rule | KILLED: 2 failed |

13 of 13 killed. The 5 survivors of the previous run are now killed (W1 by M8, S7 by M9 to M11). The fifth survivor, the integration-only URL mismatch, is covered by the unit tracker test.

### Owner-chain replay simulation
The script lines come from `generateScript` (real flags) and run against the real runtime prelude with a fake page whose hops commit on their own timers. The recording is: goto; click "Entrar" (100); scroll (200); hover (250); wait `icp/acEntrada` (300); wait `pasarela.clave.gob.es/Proxy2/ServiceProvider` (310); click "Acceso DNIe" (400); hover (450); scroll (500); wait `Proxy2/ServiceRedirect` (600); wait `pasarela-ident.clave.gob.es/IdP2/AuthenticateCitizen` (610); wait `icp/acEntrada` (620). In chain 1, both hops commit before the scroll and the hover. In chain 2, one hop commits before the passive steps, one between them and the waits, and one only after its wait has started.
- As generated: all 5 waits resolve, and the final `icp/acEntrada` does not match the earlier one.
- Any single passive step reverted to arming (scroll 3, hover 4, hover 8 or scroll 9): the waits whose hops had already committed time out, naming the step ("Timed out waiting for the navigation of step 5 ...", or step 10).
- A hop that does not recur: step 12 times out, naming the step.

### Correctness (Static Evidence)
| Requirement | Status | Notes |
|------------|--------|-------|
| Navigation fidelity | Implemented | Unchanged since 5980c72 apart from a doc comment; `hasActedSince` edges now pinned |
| Coalescing | Implemented | `isSuperseded` checks both kinds before `isSameOriginWait(WaitForUrl, WaitForUrl)`; behavior unchanged (M12, M13 killed) |
| Certificate origin derivation | Implemented | `derive-certificate-origins.ts` unchanged |
| Only navigating actions arm the navigation log | Implemented | `render-step.ts` `isPassive`, `generate-script.ts` `renderWait`, `script-prelude.ts` `at` |

### Coherence (Design)
| Decision | Followed? | Notes |
|----------|-----------|-------|
| Pairing, policy location, "acted since", same-origin merging, timeline state | Yes | As in the previous run |
| Interface sentence on page-initiated reloads | Yes | Aligned in c362184 (S6) |
| "Passive steps do not arm the replay log" (new section) | Yes | Only scroll and hover; press, check, fill, select-option, drag-and-drop and dblclick keep arming; goldens change only in those calls and the `at` runtime |
| Proposal scope | Partial | proposal.md still lists coalescing, script generation and replay as out of scope and names only `recording-capture` as modified (N3) |

### TDD Compliance
| Check | Result | Details |
|-------|--------|---------|
| TDD Evidence reported | Yes | "TDD cycle evidence" table plus a "Phase 10" table in apply-progress |
| All tasks have tests | Yes | R1 is a deletion and R4 a refactor; R2, R3, R5 and R6 name test files |
| RED confirmed (tests exist) | Yes | All named test files exist |
| GREEN confirmed (tests pass) | Yes | All pass in the full run |
| Triangulation adequate | Yes | push and replace; five `hasActedSince` cases; scroll, hover, press and reload in the generation test; three runtime cases |
| Safety Net for modified files | Partial | No Safety Net column in either table (W2, carried) |

R5's RED claim (2 prelude tests time out, 1 generation test fails) matches the run against the pre-fix source. R2 reports 3 failures under its mutation, while M8 gives 2, so the mutant definitions likely differ; the kill is confirmed either way. R3's three kills are confirmed.

**TDD Compliance**: 5/6 checks fully passed, 1 partial

### Test Layer Distribution (new or modified cases in this change, after remediation)
| Layer | Tests | Files | Tools |
|-------|-------|-------|-------|
| Unit | 47 | 7 | vitest (settle-prelude runs the real runtime in a Node subprocess with fakes) |
| Adapter (FakeCdp, unit project) | 11 | 1 | vitest |
| Integration | 6 | 1 | vitest + Patchright headless Chromium, local fixture server |
| E2E | 0 | 0 | not used |
| **Total** | **64** | **9** | |

### Changed File Coverage (remediation diff)
| File | Line % | Branch % | Uncovered | Rating |
|------|--------|----------|-----------|--------|
| `src/recording-capture/domain/classify-navigation.ts` | 100 | 100 | none | Excellent |
| `src/recording-capture/domain/coalesce-events.ts` | 100 | 100 | none (former L51 removed) | Excellent |
| `src/script-generation/domain/generate-script.ts` | 100 | 100 | none | Excellent |
| `src/script-generation/domain/render-step.ts` | 97.77 | 100 | L52 (pre-existing, outside the diff) | Excellent |
| `src/script-generation/domain/script-prelude.ts` | 100 | 100 | none (string module; behavior covered by settle-prelude tests) | Excellent |

**Average changed file coverage**: 99.6% lines

### Assertion Quality
All assertions in the remediation tests call production code. Each `toEqual([])` in the `hasActedSince` cases has a companion non-empty case with the same setup. The generation test asserts per-offset flags that differ, and the runtime tests assert both `resolved` and `Timed out`. None of the cases is a tautology, a ghost loop or an environment-only check.

**Assertion quality**: All assertions verify real behavior

### Quality Metrics
**Linter**: No errors (`pnpm lint:strict`, max-warnings 0); no `eslint-disable` in the changed files.
**Type Checker**: No errors (`pnpm typecheck`).
AGENTS.md checks for the remediation diff:
- Sizes: `script-prelude.ts` 299 lines (unchanged count), `render-step.ts` 185, `generate-script.ts` 123; test files at most 403 lines.
- Naming: booleans `isPassive`/`isFollowUp`; kebab-case files; module-named top-level `describe`; `it` only.
- Commits: four Conventional Commits (`test:`, `refactor:`, `fix:`, `docs:`), body lines at most 100 characters, no AI attribution, no `Co-Authored-By`.
- Hygiene: no banned words in the diff. `package.json` is still 0.3.0, as expected for an unreleased fix inside PR #22. Nothing under `recordings/`.

### Issues Found
**CRITICAL**: None

**WARNING**:
1. W2 (carried, documented), `apply-progress.md`: neither the TDD cycle table nor the Phase 10 table has a Safety Net column. Only P1 records a full-suite run before changing code. The history cannot be changed, and the deviation is written down.

**SUGGESTION**:
1. N1, `tests/unit/script-generation/generate-script.test.ts` passive test: the spec scenario "A click still arms" names a click, but the explicit generation test checks only `reload` and `press` as non-passive. Making `click` passive (M5) is caught only by byte goldens. Add a click row so a golden regeneration cannot hide it.
2. N2, `PASSIVE_KINDS` is defined twice, once for recording (`session-timeline.ts`) and once for replay (`render-step.ts`). Both say `{hover, scroll}`. Features cannot import each other, so a constant in `src/shared/domain/` would keep record and replay from drifting.
3. N3, `proposal.md` is stale. "Out of Scope" still lists coalescing, script generation and replay, and "Modified Capabilities" lists only `recording-capture`. Delta specs now exist for `script-library` and `script-generation`.
4. N4, `apply-progress.md`: the "Final gate" section still shows the P9 numbers (3461 passed), and the result of task 10.7 is not written in the file. This run observed 3472 passed / 7 skipped (the Engram apply-progress says 3471).
5. S1 (accepted follow-up), `navigation-tracker.ts`: a cancelled request for U still pairs when the very next start is also U.
6. S2 (accepted follow-up): `isPaired()` mutates state; a name such as `takePairing` would make that visible.
7. S9 (accepted follow-up): a page-initiated start that never commits leaves `announced` holding the flag.

### Verdict
PASS WITH WARNINGS
C1 and W1 are resolved, S3 to S8 are handled, and the R5 fix is correct and mutation-proven (13/13 killed). The owner chain resolves with scroll and hover between each click and its late waits. All three gates exit 0 in the pinned worktree. The one remaining WARNING is a documented process gap.
