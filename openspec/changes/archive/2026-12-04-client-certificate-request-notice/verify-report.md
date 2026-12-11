```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:62fe4471485f45567879041b702dcc06b9d98ee4d30a1978ed56f6841a37742b
verdict: pass
blockers: 0
critical_findings: 0
requirements: 8/8
scenarios: 63/63
test_command: pnpm quality && pnpm test:coverage
test_exit_code: 0
test_output_hash: sha256:7d5b3305a58f58a0fd3b3ade15d80876130411e2ed52003e0363edddbdb2b96b
build_command: pnpm build
build_exit_code: 0
build_output_hash: sha256:df81a00fdbb93bbf4493453f13e9c899fffe6203ef2b93cc5a8ca56cf67315bf
```

## Verification Report

**Change**: client-certificate-request-notice
**Version**: delta specs recording-capture, script-library, tui (8 requirements, 63 scenarios)
**Mode**: Strict TDD
**Candidate**: branch `feat/certificate-vault`, HEAD `14c8da6` (11 commits `02869c6..14c8da6` on `c999cd5`)
**Persistence**: the validator is unavailable (gentle-ai 3.7.0 has no `sdd-verify-validate`). The report is persisted because the orchestrator explicitly asked for hybrid persistence, as in earlier verify reports of this project. The envelope counts were checked by hand against the specs.

**Verdict**: PASS WITH WARNINGS. No CRITICAL finding; 4 WARNINGs (one flaky headless integration test, partial strict-TDD evidence, one vacuous assertion, design table drift) and 7 SUGGESTIONs.

### Completeness

| Metric | Value |
|--------|-------|
| Tasks total | 41 |
| Tasks complete | 41 |
| Tasks incomplete | 0 |

### Build and tests execution

| Command | Exit | Result |
|---|---|---|
| `pnpm quality` (typecheck, lint:strict, format:check, deadcode, deps:check, test) | 0 | 288 files passed, 2 skipped; 3202 tests passed, 7 skipped (opt-in real keystore, real browser, headed dialog). Prettier clean; knip clean; depcruise "no dependency violations" (317 src modules / 983 deps, 653 test modules / 2624 deps) |
| `pnpm test:coverage` | 0 | 3202 passed, 7 skipped. Statements 98.14%, branches 94.68%, functions 98.11%, lines 98.97% |
| `pnpm build` | 0 | built; `package.json` version still 0.3.0; no tag or release |

`test_output_hash` is the SHA-256 of the `pnpm quality` output followed by the `pnpm test:coverage` output; `build_output_hash` is the SHA-256 of the `pnpm build` output; `evidence_revision` hashes HEAD plus both hashes.

New tests of this change all ran and passed in the gate: unit 83 tests in 11 new files, integration 15 tests in 3 new files, e2e 2 tests in 1 new file, plus additions in 24 modified test files.

### Flakiness runs

| Run set | Runs | Failures |
|---|---|---|
| `pnpm vitest run tests/unit/recording-capture tests/integration/recording-capture` (plain) | 12 (9 + 3 after a rebuild) | 1: run 1, `certificate-request-detection.test.ts > reports a subresource of a page that needs no certificate` timed out after 8747 ms (`Error: waiting for https://127.0.0.1:55599`, line 77) |
| same, with `tests/integration/composition`, under 6 extra headless browsers of load | 2 | 0 |
| same, traced with `DEBUG=pw:protocol` | 8 | 1: `patchright-browser-session.test.ts > signals > puts the candidate Playwright finds once first` (pre-existing test, not changed by this diff; not attributed to this change) |
| mTLS tests: `certificate-request-detection`, `e2e/certificate-requests/mtls-notice`, `e2e/certificate-vault/mtls-replay` | 3 | 0 (12/12 each run) |
| Scratch probes (headless, scratch profiles): raw Chromium subresource on the mTLS fixture | 106 iterations, up to 8 parallel | 0; always `net::ERR_BAD_SSL_CLIENT_AUTH_CERT` |
| Scratch probes: the real adapter (`startPatchrightSession`) | 72 iterations, 8 parallel | 0; the signal always arrived |

The apply agent's transient failure is reproduced (1 of 22 combined runs here). See WARNING 1 for cause and fix.

### Spec compliance matrix

All tests below passed in `pnpm quality` and `pnpm test:coverage`.

**recording-capture / Client certificate request detection**

| Scenario | Test | Result |
|---|---|---|
| Certificate needed error on https | `tests/unit/recording-capture/certificate-requests.test.ts > certificateRequestOrigin > yields the origin of https://secure.test/app` | COMPLIANT |
| Bad certificate error on https | same file, `HTTPS://Secure.test:443/x?y=1#z` row | COMPLIANT |
| Non-default port kept | same file, `:8443` row | COMPLIANT |
| Other error ignored | same file, `ignores the error text` rows (`ERR_CONNECTION_REFUSED`, `ERR_CERT_AUTHORITY_INVALID`, near misses); integration `reports nothing for a request that fails for another reason` (actually `net::ERR_UNSAFE_PORT`, see SUGGESTION 1) | COMPLIANT |
| Http URL ignored | unit `ignores a URL that is not https` | COMPLIANT |
| Unparsable URL ignored | unit `ignores an unparsable URL without throwing` | COMPLIANT |
| Popup and subresource covered | `tests/integration/recording-capture/certificate-request-detection.test.ts > reports a subresource...`, `reports a popup...`, `reports the origin of a start page...` (headless Chromium, mTLS fixture) | COMPLIANT (flaky, WARNING 1) |
| Not a timeline event | `tests/unit/recording-capture/recording-session.test.ts > client certificate requests > adds no event and moves no offset` | COMPLIANT |

**recording-capture / Certificate requests collected and saved**

| Scenario | Test | Result |
|---|---|---|
| No request | `recording-session.test.ts > writes no key at all when no site asked`; `tests/integration/composition/certificate-requests.test.ts > writes no key and reports none`; `tests/unit/script-library/library-service-certificate-requests.test.ts > keeps the file byte-identical`; e2e `writes no key for a server that asks for no certificate`. Independent old-vs-new byte comparison below | COMPLIANT |
| One origin | `recording-session.test.ts > saves the origins in first-seen order`; `recording-certificate.test.ts > removes nothing when no certificate was chosen` (same object, no `certificate` key); e2e `stores and returns the origin of a site that requires a certificate` | COMPLIANT |
| Repeated origin | `recording-session.test.ts > saves the origins in first-seen order without repeats`; integration composition `agrees across the stop result, the closing update and the file` | COMPLIANT |
| Covered origin removed | `tests/unit/composition/recording-certificate.test.ts > drops the origins the assignment covers, derived ones included` (exact scenario data) | COMPLIANT |
| All covered | same file `omits the key when every request is covered` | COMPLIANT |
| Assignment not extended | same file `never extends the assignment with requested origins`; library `does not merge them in` | COMPLIANT |
| Cap | same file `keeps the first 32 of the 64 the run collected when nothing is covered`; `recording-session.test.ts > keeps up to 64 distinct origins` | COMPLIANT |
| Covered origins do not take cap slots | same file `removes covered origins before the cap, so survivors fill it` (32 covered + 32 others) | COMPLIANT |
| Saved on interruption | `recording-session.test.ts > keeps the origin when the user closes the browser` and `saves a new origin on its own after the debounce`; integration composition `reports the origins on the closing update when the browser is closed` | COMPLIANT |
| Save result exposes the origins | `tests/unit/composition/recording-views.test.ts > resolves stop with the origins the save stored`; integration composition test 1; e2e test 1 | COMPLIANT |

**script-library / Certificate requests in the recording schema**

| Scenario | Test | Result |
|---|---|---|
| Round trip | `parse-recording.test.ts > round-trips the requested origins in order`; library-service tests save and reload `https://d.test:8443` | COMPLIANT |
| Legacy file | `parse-recording.test.ts > reads a legacy file as valid with no requests and no key`; library `keeps the file byte-identical` | COMPLIANT |
| Not an array ignored | `parse-recording.test.ts > never invalidates the recording for` (string, number, object); `parse-certificate-requests.test.ts > reads %s as no requests` | COMPLIANT |
| Invalid entries dropped | `parse-certificate-requests.test.ts > drops entries that are not strings or not https URLs` (exact spec list) | COMPLIANT |
| Entries normalized and deduplicated | same file `normalizes to the origin and removes repeats` | COMPLIANT |
| Capped at 32 | same file `keeps the first 32 distinct origins` | COMPLIANT |
| Empty after cleaning | same file and `parse-recording.test.ts > leaves the key absent when ... cleans to nothing` | COMPLIANT |

**script-library / Certificate requests preserved by library operations**

| Scenario | Test | Result |
|---|---|---|
| Rename keeps requests | `library-service-certificate-requests.test.ts > keeps them when the recording is renamed` | COMPLIANT |
| Change browser keeps requests | same file `keeps them when the browser changes` | COMPLIANT |
| Assign keeps requests | same file `keeps them when a certificate is assigned, and does not merge them in` | COMPLIANT |
| Unassign keeps requests | same file `keeps them when the certificate is unassigned` | COMPLIANT |
| Script unaffected | same file `scripts are byte-identical with and without requests` | COMPLIANT |

**script-library / Suggested origins for assignment**

| Scenario | Test | Result |
|---|---|---|
| No assignment, requests first | `suggest-certificate-origins.test.ts > puts the requested origins before the derived ones` | COMPLIANT |
| No assignment, no requests | same file `is only the derived origins when nothing was requested` | COMPLIANT |
| Assignment present | same file `puts the stored origins first, then requested ones, never derived ones` | COMPLIANT |
| Assignment present, no requests | same file `is just the stored origins when nothing was requested` | COMPLIANT |
| Cap with requests | same file `keeps all 30 requested origins first...` | COMPLIANT |
| Cap with stored origins | same file `keeps 31 stored origins and only the first requested one` | COMPLIANT |

**tui / Certificate request notice after recording**

| Scenario | Test | Result |
|---|---|---|
| One origin | `tests/unit/tui/recording-flow.test.ts > names the saved origins after the user stops`; `tests/integration/tui/certificate-request-notice.test.ts > shows the notice after stop...`; `certificate-request-notice.test.ts > names one origin` | COMPLIANT |
| Several origins | `recording-flow.test.ts > lists several origins in order...`; unit notice two/three origins; integration `lists several origins` | COMPLIANT |
| No requests | `recording-flow.test.ts > shows nothing when no origin was saved, as before`; integration `shows no notice when nothing was requested`; existing library-screen goldens with `certificateNotice: null` | COMPLIANT |
| Browser closed by the user | `recording-flow.test.ts > shows it when the user closes the browser`; integration composition closing-update test | COMPLIANT |
| Covered origins not listed | composed: integration composition `leaves out the origins the launch certificate covers` + `recording-certificate.test.ts > omits the key when every request is covered` + `recording-flow.test.ts > shows nothing when no origin was saved` | COMPLIANT (across layers, SUGGESTION 4) |
| Dismiss | `tests/unit/tui/tui-controller-notice.test.ts` (any key clears, key still acts, Esc leaves, no-op key); integration `the next key clears it and does its job` | COMPLIANT |
| Save failure | `recording-flow.test.ts > shows the failure and no notice when the save fails`; integration `shows the failure and no notice when the save fails` | COMPLIANT |

**tui / Library certificate action (MODIFIED)**

| Scenario | Test | Result |
|---|---|---|
| Assign | `tui-controller-certificate-assign.test.ts > assigns a certificate with the origins derived from the recording` | COMPLIANT |
| Prefill with requests, no assignment | `certificate-app-services.test.ts > suggests the requested origins before the visited ones` + `tui-controller-certificate-assign.test.ts > prefills the requested origins before the derived ones` | COMPLIANT |
| Prefill with assignment and requests | `certificate-app-services.test.ts > suggests the stored origins, then the requested ones` + TUI `prefills the stored origins, then the requested ones` | COMPLIANT |
| Prefill with assignment, no requests | suggest unit `is just the stored origins` + TUI `edits the stored origins...` prefill check | COMPLIANT |
| Requests not saved without confirmation | TUI `saves nothing until Enter: Esc leaves the recording unchanged` | COMPLIANT |
| Confirmed requests saved | TUI `saves the requested origins when Enter confirms the untouched prefill` | COMPLIANT |
| Edit origins | TUI `edits the stored origins and saves exactly the edited list` | COMPLIANT |
| Prefill cap | suggest unit `keeps all 30 requested origins first`; the TUI joins the service result verbatim (`certificate-picker.test.ts > shows the suggested origins in the order the service gave`) | COMPLIANT (domain level) |
| Unassign | TUI `unassigns when "No certificate" is chosen` | COMPLIANT |
| Invalid origin | TUI `shows an inline error for "http://insecure.test"` / `"not a url"` | COMPLIANT |
| Paths stripped, separators | `certificate-picker.test.ts > normalizes origins: paths stripped, separators, duplicates removed` | COMPLIANT |
| Empty origins | TUI inline error row `""` | COMPLIANT |
| Too many origins | TUI `refuses 33 distinct origins...`; picker `refuses more than 32` | COMPLIANT |
| Cancel | TUI `cancels with Esc without changes` | COMPLIANT |
| Empty library | TUI `does nothing on an empty library` | COMPLIANT |
| Stale assignment | TUI `preselects "No certificate" and flags a stale assignment` and the requests variant | COMPLIANT |

**tui / Certificate shown in the library (MODIFIED)**

| Scenario | Test | Result |
|---|---|---|
| Label shown | `library-certificate.test.ts > shows the label and status of a valid assignment` | COMPLIANT |
| Missing or expired | same file `warns about a missing and an expired certificate` | COMPLIANT |
| Status unknown | same file `says the status is unknown when the vault could not be listed` | COMPLIANT |
| Requests show no marker | integration composition `two rows differing only by requests render alike`; `summarize-recording.test.ts > shows no marker for certificate requests` | COMPLIANT |

**Compliance summary**: 63/63 scenarios compliant; 8/8 requirements. One covering test is flaky (WARNING 1).

### Byte-identical behavior without requests (check 3)

Independent scratch comparison, old tree `c999cd5` (via `git archive`) against HEAD, same inputs, no certificate request:

- `RecordingRun` final save, with and without a launch certificate: identical JSON.
- `withCertificateAssignment` with no choice and with a choice: identical output.
- Library operations on `BASIC_RECORDING`, `MULTI_TAB_RECORDING` and a recording with an assignment (save, change browser, assign, unassign, regenerate script, rename): 18 of 18 `recording.json` and `script.mjs` outputs identical.

So a recording without requests gains no `certificateRequests` key and existing files round-trip unchanged.

### Correctness (static evidence)

| Requirement | Status | Notes |
|---|---|---|
| Detection | Implemented | `watchCertificateRequests` on the context-level `requestfailed`, registered before the first page and the start `goto` (`patchright-browser-session.ts:71-80,123`); exact-match error set and `normalizeOrigin` (`certificate-requests.ts:7-30`) |
| Collected and saved | Implemented | `RecordingRun.addCertificateRequest` skips handoff origins, keeps 64, schedules the debounced save, and returns early so no event or publish happens (`recording-session.ts:127-157`); conditional key in `snapshot()` (`:221-223`); covered removal then cap 32 in `withCertificateAssignment` (`recording-certificate.ts:51-118`); tracker on the innermost sink (`saved-certificate-requests.ts`) |
| Schema | Implemented | `parseCertificateRequests` lenient; `readCertificateRequests` adds the key only when non-empty (`parse-recording.ts:130-136`) |
| Preserved by operations | Implemented | `library-service.ts` unchanged; parse carries the field |
| Suggested origins | Implemented | `suggest-certificate-origins.ts` |
| Notice | Implemented | `recording-flow.ts` `leave()` shows the error or else the notice; `isEnding` guard; `certificateRequestNotice`; `wrappedWarningLines` |
| Library `c` prefill | Implemented | `certificate-assign-flow.ts` always calls `suggestedOrigins`; `preselectPicker` always uses it |
| No marker in rows | Implemented | summaries unchanged |

### Coherence (design)

| Decision | Followed? | Notes |
|---|---|---|
| 1 Signal union (`PageSignal` / `CertificateRequestSignal`) | Yes | `applySignal` takes `PageSignal` |
| 2 Context-level detection before `goto`, hub holds early signals | Yes | |
| 3 Collection: first-seen, skip handoff, 64, debounced save | Yes | |
| 4 Coverage: drop covered, then cap 32, omit empty key, never extend | Yes | |
| 5 Lenient parse, key only when non-empty, `library-service.ts` unchanged | Yes | |
| 6 Pure `suggestCertificateOrigins`; TUI always calls it | Yes | |
| 7 Tracker on the innermost sink; `stop()` resolves `SavedRecordingView`; closing update carries the list | Yes | |
| 8 `isEnding` (renamed from `isStopping`), discard sets it | Yes | |
| 9 `certificateNotice` + `library-notice`; `dismissNotice()` before the null-intent return; clear only while a notice shows | Yes | |
| File-change table | Partly | `src/tui/application/ports/app-services.ts` and `tests/support/session-rig.ts` are listed but were not modified (the types live in `app-views.ts`); see WARNING 4 |

### AGENTS.md rules (check 1)

| Rule | Result | Evidence |
|---|---|---|
| Hexagonal boundaries, features never import each other | Pass | Script over the changed non-composition files found no import of another feature; `deps:check` clean without config changes; only `src/composition/` imports script-library domain |
| Patchright only in adapters | Pass | only `src/recording-capture/adapters/patchright-browser-session.ts` imports it among changed files |
| Functions <= 40, files <= 300 (tests <= 800) | Pass | `lint:strict` exit 0 (counts skip blanks and comments). Largest changed sources: `tui-controller.ts` 288, `recording-session.ts` 274 physical lines. Two test files exceed 800 physical lines but were already over before (`tui-controller.test.ts` 854 -> 860, `create-app-services.test.ts` 814 -> 815) and pass the rule |
| Naming | Pass | lint clean |
| No `console` in `src/` | Pass | no added `console.` in the src diff |
| No literal `headless: false` | Pass | none in the diff |
| Tests never open windows | Pass | new browser tests use `launchPersistent` (headless by default) or `isHeadless: true` |
| No real profiles or OS keystore | Pass | fresh `mkdtemp` profiles, `BUNDLED_CHOICE`, scratch roots, `createMemoryKeyStore()`, memory-vault rig |
| Owner rule: the three banned words | Pass | none in the full content of any changed file, in the diff, or in the commit messages; no AI attribution trailers |
| No version bump | Pass | `package.json` not in the diff; 0.3.0 |

### TDD compliance

| Check | Result | Details |
|---|---|---|
| TDD evidence reported | Yes | table in apply-progress.md |
| All tasks have tests | Yes | behavior tasks have test files; 0.x is type-only (`contract-types.test.ts`); 10-12 are docs and gates |
| RED confirmed (tests exist) | Yes | every listed test file exists |
| GREEN confirmed (tests pass) | Yes | all pass in the gate; one is flaky |
| Triangulation adequate | Yes | multi-case tables for every behavior |
| Safety net for modified files | Partial | no per-task safety-net column; only a global baseline (273 files / 3062 tests) |
| Test-first order | Partial | apply-progress.md:40-42: 5.2 and 6.1 written together with the code, 8.2 and 9.x after the code (regression coverage) |

**TDD compliance**: 5/7 checks fully met (WARNING 2).

### Test layer distribution (new test files)

| Layer | Tests | Files | Tools |
|---|---|---|---|
| Unit | 83 | 11 | vitest |
| Integration | 15 | 3 | vitest, headless Patchright Chromium, fake terminal |
| E2E | 2 | 1 | vitest, headless Patchright Chromium, mTLS fixture |
| **Total** | **100** | **15** | plus additions in 24 modified test files |

### Changed file coverage

| File | Line % | Branch % | Uncovered (changed code) | Rating |
|---|---|---|---|---|
| `src/composition/recording-certificate.ts` | 100 | 100 | none | Excellent |
| `src/composition/saved-certificate-requests.ts` | 100 | 100 | none | Excellent |
| `src/composition/recording-views.ts` | 100 | 100 | none | Excellent |
| `src/composition/recording-launch.ts` | 100 | 95 | none in the diff | Excellent |
| `src/composition/certificate-app-services.ts` | 100 | 94.44 | none in the diff | Excellent |
| `src/recording-capture/domain/certificate-requests.ts` | 100 | 100 | none | Excellent |
| `src/recording-capture/application/recording-session.ts` | 100 | 100 | none | Excellent |
| `src/recording-capture/adapters/patchright-browser-session.ts` | 96.07 | 83.33 | branch at :76 (`failure === null`, defensive) | Excellent |
| `src/script-library/domain/parse-certificate-requests.ts` | 100 | 100 | none | Excellent |
| `src/script-library/domain/suggest-certificate-origins.ts` | 100 | 100 | none | Excellent |
| `src/script-library/domain/parse-recording.ts` | 100 | 98.07 | none in the diff | Excellent |
| `src/tui/domain/certificate-request-notice.ts` | 100 | 83.33 | `?? ''` fallback at :4 (unreachable) | Excellent |
| `src/tui/application/recording-flow.ts` | 97.53 | 92.68 | none in the diff | Excellent |
| `src/tui/application/library-flow.ts` | 97.18 | 92.5 | none in the diff | Excellent |
| `src/tui/application/tui-controller.ts` | 96.93 | 89.18 | none in the diff | Excellent |
| `src/tui/render/screens/library-screen.ts` | 100 | 94 | empty-library error branch at :159 | Excellent |
| `src/tui/render/warning-lines.ts`, `domain/reduce-library.ts`, `domain/certificate-picker.ts`, `domain/app-reducer.ts` | 100 | 87.5-100 | none in the diff | Excellent |

### Mutation check (scratch copy of HEAD, each mutation reverted)

14 mutations, 13 caught, 1 equivalent:

| # | Mutation | Caught by |
|---|---|---|
| M1 | no covered-origin filter | 5 tests (unit + integration composition) |
| M2 | tracker keeps the previous list after a failed save | `saved-certificate-requests.test.ts` |
| M3 | no `isEnding` guard on the closing update | 4 tests |
| M4 | `handleKey` no longer dismisses the notice | 4 tests |
| M5 | snapshot always writes the key | 2 tests |
| M6 | substring error match | 2 tests |
| M7 | watcher registered after the start `goto` | 2 headless integration tests |
| M8 | derived origins before requested ones | 3 tests |
| M9 | parser always adds the key | 12 tests |
| M10 | requests on every update | 1 test |
| M11 | cap before removing covered origins | 3 tests |
| M12 | handoff origins not skipped | 1 test |
| M13 | no `return` after the failure in `leave()` | survived, equivalent: a failed stop always leaves `savedRequests` empty |
| M14 | page-level instead of context-level listener | popup integration test |

### Assertion quality

| File | Line | Assertion | Issue | Severity |
|---|---|---|---|---|
| `tests/integration/composition/certificate-requests.test.ts` | 46-50 | `updates.slice(0, -1).every(...)).toBe(true)` | Vacuous: the session emits only `certificate-requested` signals, which never publish, so `updates` holds just the closing update and `every` runs over an empty array. The same property is asserted non-vacuously in `tests/unit/composition/recording-views.test.ts > puts the stored origins on the closing update only` | WARNING |

**Assertion quality**: 0 CRITICAL, 1 WARNING. No tautologies, no ghost loops over empty collections (other loops are guarded by a length assertion), no CSS-class assertions.

### Quality metrics

**Linter**: no errors, 0 warnings (`eslint . --max-warnings 0`).
**Type checker**: no errors (node, in-page, tests).

### Issues found

**CRITICAL**: none.

**WARNING**:

1. Flaky headless integration test. `tests/integration/recording-capture/certificate-request-detection.test.ts:90-96` ("reports a subresource of a page that needs no certificate") failed in 1 of 22 combined runs. Both known failures, this one and the apply agent's, happened on the first run after heavy activity. The 8 s `vi.waitFor` (`:70-82`) never saw the mTLS origin, although `record()` had returned after about 0.7 s, so the page had loaded and the render-blocking script request had already ended. Its error message (`waiting for <origin>`) records nothing else, so the exact cause could not be captured.
   - Most likely cause (not confirmed): the fixture negotiates TLS 1.3 with Chromium (checked: `TLSv1.3`). In TLS 1.3 the server rejects the missing client certificate after the client has finished the handshake and may already have sent the HTTP request. Node then destroys the socket. If unread request bytes turn that close into a TCP reset that Chromium sees before the alert, Chromium reports `net::ERR_CONNECTION_RESET`. The classifier ignores that error, as the spec requires, so no signal ever arrives. A scratch server that resets after the handshake produced `net::ERR_CONNECTION_RESET` 8 of 8 times, which shows the mechanism exists. The normal fixture produced `net::ERR_BAD_SSL_CLIENT_AUTH_CERT` 106 of 106 times, so the race is rare and depends on load.
   - How to make it deterministic:
     - (a) First make the failure explain itself: in the test, collect `browser.context.on('requestfailed')` URLs with `failure()?.errorText`, plus the fixture's `tlsClientError` codes, and include them in the `waitFor` error.
     - (b) Remove the race from the fixture: start the detection tests' mTLS server with `maxVersion: 'TLSv1.2'`. This could be an option on `startMtlsServer` in `tests/support/mtls-server.ts:48-66`, so `mtls-replay` keeps TLS 1.3. With TLS 1.2 and no ALPN (so no False Start), Chromium should send no request before the server's Finished, so the rejection happens inside the handshake. A probe confirmed `net::ERR_BAD_SSL_CLIENT_AUTH_CERT` 8 of 8 times with TLS 1.2. After the change, confirm it with repeated combined runs.
     - (c) Do not use `retry` as the fix, because it only hides the race.
   - The same race can affect the start-page and popup tests and the `mtls-notice` e2e.
2. Strict TDD evidence is partial (apply-progress.md:40-42). For 5.2 and 6.1 the test and the code were written in one step, and RED was confirmed afterwards. Tests for 8.2 and 9.x were written after the code. There is no per-task safety-net record. The report is honest about this, and the mutation check shows the tests have teeth.
3. A vacuous assertion at `tests/integration/composition/certificate-requests.test.ts:46-50` (see Assertion quality). Emit a page signal before the requests so earlier updates exist.
4. Design file-change table drift (`design.md` "File Changes"). `tui/application/ports/app-services.ts` and `tests/support/session-rig.ts` are listed as modified but were not changed. The second one is recorded in apply-progress, the first is not. This is a docs-only fix.

**SUGGESTION**:

1. `certificate-request-detection.test.ts:25-26`: Chromium blocks `https://127.0.0.1:9` as `net::ERR_UNSAFE_PORT` (seen in the CDP trace), so no connection is ever refused. The test still proves "another error emits nothing", but the comment is wrong. Fix the comment, or use a port from a server that was opened and then closed, to really get `ERR_CONNECTION_REFUSED`.
2. `tests/e2e/certificate-requests/mtls-notice.test.ts:105-116`: task 9.3 asked for the control recording's bytes to match a pre-feature recording, but the test only checks that the key is absent. Byte identity is covered by unit tests and by this report's old-vs-new comparison.
3. Optional chaining on page waits (`mtls-notice.test.ts:111-113`, `certificate-request-detection.test.ts:107-108,114-115`) silently skips the wait when no page exists. Assert that the page exists first.
4. Add one composed test for tui "Covered origins not listed": launch with `c1` for `a.test`, emit only `a.test`, and expect `stop()` to resolve `[]` and no notice to show.
5. Recording runs headed by default, but detection is only tested headless. Add an opt-in headed test gated by `BROWSER_RECORDER_HEADED_TESTS=1`, like `headed-dialog.test.ts`.
6. `README.md:250` limits: also say that a server that resets the connection instead of sending the TLS alert is not detected (shown above as `net::ERR_CONNECTION_RESET`).
7. A pre-existing test, `patchright-browser-session.test.ts > puts the candidate Playwright finds once first`, failed once under heavy `DEBUG=pw:protocol` tracing. This diff does not change it; track it separately.

### Verdict

PASS WITH WARNINGS. All 41 tasks are done, all 63 scenarios have passing runtime coverage, and every gate exits 0. Behavior without certificate requests is byte-identical. The flaky mTLS subresource test should be made deterministic (WARNING 1, fix b) before the PR merges.
