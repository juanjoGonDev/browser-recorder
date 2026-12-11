```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:a90b18e90eb73836b06caf00f528ac23e4483942f3803a5e737417609c0b8462
verdict: pass-with-warnings
blockers: 0
critical_findings: 0
requirements: 17/18
scenarios: 109/110
test_command: pnpm quality
test_exit_code: 0
test_output_hash: sha256:08ea372a24b36a331e69c958220608d3ddde1190a61d582e5268be3025dfb8f8
build_command: pnpm build
build_exit_code: 0
build_output_hash: sha256:a58a8ad118c0eb362ab6ea76ef5c2d681a7d0d5f721112e217c4375716dbe55a
```

## Verification Report

**Change**: client-certificate-chain-completion
**Version**: delta specs server-trust (new), replay, script-generation, recording-capture, environment-setup, cli, repository-quality (18 requirements, 110 scenarios)
**Mode**: Strict TDD
**Candidate**: re-verification of HEAD `6bd8d08` (`86868b4..6bd8d08`: `94a43e7`, `ad4baa4`, `6bd8d08`). The first verification, kept below, covered HEAD `86868b4` (`a1bee7c..86868b4` on top of `2ed35b3`), compared with `14c8da6`. `2ed35b3` is the test-only determinism fix for `client-certificate-request-notice` and was checked too.
**Persistence**: the validator is unavailable (gentle-ai 3.7.0 has no `sdd-verify-validate`). The report is persisted because the orchestrator explicitly asked for hybrid persistence, as in earlier verify reports of this project. The envelope counts were checked by hand against the specs (`grep -c` of `### Requirement:` and `#### Scenario:`).

**Verdict**: PASS WITH WARNINGS after the final gate run at `75b0921` (see "Final gate" at the end). Before that: FAIL, on gate evidence only (re-verification at `6bd8d08`). The remediation closes the first CRITICAL ("No caching across launches" now has a test that fails when results are cached), W1-W5, W7-W11 and S1-S3, and every re-applied mutant is killed. 109/110 scenarios are compliant; the one partial is W6, accepted. The single blocker is that the one `pnpm quality` run exited 1 on a flaky test outside this change (`certificate-request-detection`, from `client-certificate-request-notice`). One green `pnpm quality` run turns this into PASS WITH WARNINGS. See "Re-verification" at the end; the sections between here and it record the first verification at `86868b4`.

### Completeness

| Metric | Value |
|--------|-------|
| Tasks total | 58 |
| Tasks complete | 58 |
| Tasks incomplete | 0 |

Commits `2ed35b3..86868b4` are Conventional Commits with no AI attribution. `package.json` `version` is still 0.3.0. The worktree is clean, nothing was staged, and `recordings/` mtimes did not change during verification.

### Build and tests execution

| Command | Exit | Result |
|---|---|---|
| `pnpm quality` (typecheck, lint:strict, format:check, deadcode, deps:check, test) | 0 | 305 files passed, 2 skipped. 3379 tests passed, 7 skipped (opt-in: real keystore, real browser, headed dialog; none of the new tests). Prettier clean, knip clean, depcruise "no dependency violations" (337 src modules / 1027 deps, 691 test modules / 2777 deps). 125 s. |
| `pnpm test:coverage` | 0 | 3379 passed, 7 skipped. Statements 98.14% (5506/5610), branches 94.82% (2693/2840), functions 98.15% (1752/1785), lines 98.94% (4979/5032). |
| `pnpm build` | 0 | Build script completed. |
| Changed test files only (37 unit and integration files, JSON reporter) | 0 | 477/477 passed |

Output hashes: `quality.log` sha256:b2c87b2f..., `coverage.log` sha256:91b6c3df..., `build.log` sha256:df81a00f.... `test_output_hash` is the sha256 of `quality.log` followed by `coverage.log`.

**Flakiness**

| Run | Result |
|---|---|
| `pnpm vitest run tests/e2e/server-trust` x3 | 5/5, 5/5, 5/5 |
| `pnpm vitest run tests/integration/server-trust tests/integration/composition/production-replay-server-trust.test.ts` x3 | 44/44, 44/44, 44/44 |
| `pnpm vitest run tests/unit/recording-capture tests/integration/recording-capture` x5 (the `2ed35b3` determinism fix) | 601 passed / 2 skipped, five times out of five |

### Spec Compliance Matrix

Abbreviations: `U` = `tests/unit`, `I` = `tests/integration`, `E` = `tests/e2e`. Every test named here passed in the gate runs.

**server-trust (9 requirements, 51 scenarios)**

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Applies only with a client certificate | No certificate, no probe | `U/composition/client-certificate-launch > never completes for an unassigned recording`; `I/composition/certificate-services > never completes for a recording without a certificate`; `U/composition/recording-launch-server-trust > never completes or trusts a recording without a certificate`; scratch parity (0 `tls.connect`, 0 `http(s).get`, 0 CA calls) | COMPLIANT |
| | Certificate triggers completion | `U/composition/client-certificate-launch > completes the chains of the assigned origins once, after the unlock`; `I/composition/production-replay-server-trust > completes before the child is spawned` | COMPLIANT |
| Origin probe | TLS 1.3 server requiring a certificate | `I/server-trust/node-tls-chain-probe > reads the leaf of a TLS 1.3 server that requires a certificate` | COMPLIANT |
| | TLS 1.2 server requiring a certificate | `... > reads the leaf of a TLS 1.2 server through the error path` (a mutant that drops the error-path read fails it) | COMPLIANT |
| | Already read chain not overwritten | No test provokes "secure, then error". The `isDone` guard is there (`node-tls-chain-probe.ts:55`), and the probe destroys the socket on `secureConnect`, so the TLS 1.3 test never sees the later error | PARTIAL |
| | Parallel probing | `U/server-trust/application/complete-server-chains > starts every probe before any of them finishes` (a sequential mutant fails it) | COMPLIANT |
| | Unreachable origin | `node-tls-chain-probe > gives nothing for a refused port, without rejecting` | COMPLIANT |
| Completion only for an incomplete chain | Complete chain | `U/server-trust/application/walk-issuer-chain > fetches nothing when a trusted certificate issued the last one`, `... trusted by fingerprint` | COMPLIANT |
| | Missing intermediate | `walk-issuer-chain > returns the fetched issuer after one hop`; `E/server-trust/aia-chain-completion > ... the AIA server is hit` | COMPLIANT |
| | Leaf without AIA | `U/server-trust/domain/ca-issuers > gives nothing when there is no AIA extension`; `walk-issuer-chain > keeps nothing when the walk ends at an untrusted issuer` (a certificate without AIA ends the walk with `[]`) | COMPLIANT |
| AIA CA Issuers fetching and limits | DER intermediate | `I/server-trust/node-http-issuer-fetcher > returns a DER body`; inspector DER parse | COMPLIANT |
| | PEM intermediate | `... > returns a PEM body`; `node-x509-certificate-inspector > parses the same certificate from DER and from PEM` | COMPLIANT |
| | PKCS#7 skipped | `node-x509-certificate-inspector > gives null for garbage, an empty body and a PKCS#7 bundle` | COMPLIANT |
| | Non-http scheme | `U/server-trust/domain/issuer-url > rejects ftp/file/ldap`; `ca-issuers > skips ldap URLs and URLs with credentials` | COMPLIANT |
| | Credentials in URL | `issuer-url > rejects http://user:pw@...`, `https://user@...`; `ca-issuers` same | COMPLIANT |
| | No cookies | `node-http-issuer-fetcher > sends no cookie or authorization header, even after a Set-Cookie` | COMPLIANT |
| | Redirect limit | `... > follows two redirects and refuses a third` (a `>` for `>=` mutant fails it) | COMPLIANT |
| | Redirect to another scheme | `... > does not follow the redirect /to-file`, `/to-ftp`; `issuer-url > refuses file:///etc/passwd` | COMPLIANT |
| | Size cap | `... > discards a body whose content-length is over 64 KiB`; `... > stops reading a streamed body over 64 KiB` passes even without the streaming cap (W4) | PARTIAL |
| | Fetch timeout | `... > gives up when the server never answers` (injected 200 ms; a no-timeout mutant fails it) | COMPLIANT |
| | Hop limit | `walk-issuer-chain > gives up after three fetches when a fourth issuer is still missing` | COMPLIANT |
| | URL cap | `walk-issuer-chain > never fetches a sixth URL`; `ca-issuers > returns only the first five fetchable URLs of seven` | COMPLIANT |
| | Non-200 response | `... > returns nothing for a 404 even with a certificate body` | COMPLIANT |
| | Redirect to a credentialed URL | `... > does not follow the redirect /to-credentials` targets `127.0.0.1:80`, so it cannot tell "not followed" from "refused". The domain `redirectTarget` test covers the rule (W3) | PARTIAL |
| | HTTPS issuer URL is verified | `... > gives nothing for an https server Node does not trust` (a `rejectUnauthorized: false` mutant fails it) | COMPLIANT |
| | PEM budget | `U/server-trust/domain/extra-certificates > drops a chain that would overflow the budget whole...`; `complete-server-chains > drops the chain that would pass the PEM budget` | COMPLIANT |
| | Overall deadline | `complete-server-chains > keeps the finished origin and aborts the slow one at the deadline` (fake timers; a no-deadline mutant fails it) | COMPLIANT |
| | No caching across launches | (none found). No test runs two completions for the same origin and counts the probes or fetches; the e2e only checks that `/intermediate.cer` was hit once | UNTESTED |
| Accepting a fetched intermediate | Valid walk accepted | `walk-issuer-chain > returns the fetched issuer after one hop`; `node-x509-certificate-inspector > says the intermediate issued the leaf...`; e2e | COMPLIANT |
| | Not a CA | `walk-issuer-chain > keeps a CA that does not issue apart from an issuer that is not a CA`; inspector CA flag | COMPLIANT |
| | Next URL after a rejected response | `walk-issuer-chain > tries the second URL after a first response that is not a CA` | COMPLIANT |
| | Issuer loop | `walk-issuer-chain > ends with nothing when an AIA loop points back into the walk` passes because the looped-back leaf is `CA:FALSE`. The self-issued case ends at the hop limit. Removing loop detection passes every test (W2) | PARTIAL |
| | Expired intermediate | `walk-issuer-chain > skips an expired issuer and one that is not valid yet`; `certificate-facts` boundaries | COMPLIANT |
| | Not yet valid intermediate | same tests | COMPLIANT |
| | Name matches but signature does not | `node-x509-certificate-inspector > refuses the impostor` passes on the AKID/SKID mismatch inside `checkIssued`. Removing `verify` passes all 113 server-trust tests (W1) | PARTIAL |
| | Does not issue the previous certificate | `walk-issuer-chain > skips a response that does not issue the certificate, then tries the next` | COMPLIANT |
| | Walk ends at an untrusted issuer | `walk-issuer-chain > keeps nothing when the walk ends at an untrusted issuer`; `E/... > adds nothing and sends no certificate when the root is trusted nowhere` | COMPLIANT |
| | Two-intermediate chain | `walk-issuer-chain > returns both fetched issuers after two hops, nearest first` | COMPLIANT |
| | Shared intermediate | `complete-server-chains > returns a certificate needed by two origins once` | COMPLIANT |
| | Self-signed untrusted leaf | `walk-issuer-chain > ends with nothing when a self-issued certificate is fetched again` covers "nothing kept". "Verification still fails in the browser" is not tested for a self-signed leaf | PARTIAL |
| Failures are silent and never fatal | Probe throws | `complete-server-chains > survives a probe that throws and a fetcher that rejects` | COMPLIANT |
| | Malformed AIA body | `walk-issuer-chain > skips a body that is not a certificate`; inspector garbage gives null | COMPLIANT |
| | Launch proceeds | `E/... > adds nothing and sends no certificate when the root is trusted nowhere` (the real completion yields `[]` and the child runs); `production-replay-server-trust > keeps stderr empty and exits 0 when the completion rejects` | COMPLIANT |
| Server verification is never disabled | Probe is the only unverified connection | No source-scan test. The fetcher https test and the e2e controls show that the fetch and the replay child verify, and the spawn env is unchanged. A `grep` by the verifier confirms that `rejectUnauthorized: false` appears only at `node-tls-chain-probe.ts:41` and `NODE_TLS_REJECT_UNAUTHORIZED` appears nowhere (W5) | PARTIAL |
| | Probe sends no certificate | `node-tls-chain-probe > sends no client certificate` (a mutant that adds a pfx fails it) | COMPLIANT |
| The Node CA list while a certificate is in use | Union with empty extras | `U/server-trust/application/trust-extra-certificates > still adds the system store when there are no extra certificates`; `complete-server-chains > trusts a root that only the system store holds` | COMPLIANT |
| | Union with extras | `trust-extra-certificates > sets the default, system and extra certificates without repeats` | COMPLIANT |
| | Restored after recording | `recording-launch-server-trust > restores the list once when the recording is stopped / discarded / user closes the browser`; e2e "gone after" | COMPLIANT |
| | Later recording without certificate | e2e: after stop the list equals `baseline + root` (fingerprint set); `recording-launch-server-trust > never completes or trusts a recording without a certificate` | COMPLIANT |
| | Restore on launch failure | `recording-launch-server-trust > restores the list when the launch fails after the list was set` | COMPLIANT |
| No secrets in the process | Ports carry no secrets | No test. `pnpm typecheck` holds the port signatures (origins, `AbortSignal`, DER/PEM bytes), and `node-tls-chain-probe > sends no client certificate` checks the probe (W6) | PARTIAL |

**replay (2 requirements, 10 scenarios)**: all COMPLIANT.

| Scenario | Test |
|---|---|
| With assignment | `U/replay/replay-runner-certificate > spawns with the legacy flag first...`, `> writes the hand-off line as the first stdin write`, `> keeps the secret out of argv and env` |
| Hand-off carries the list | `I/composition/certificate-services > completes the assigned origins and hands the PEMs over stdin`; `production-replay-server-trust > completes the assigned origins and passes the PEMs to the script`; `U/replay/certificate-handoff > renders the versioned single-line contract` |
| Empty list still present | `certificate-handoff > serializes an empty extra CA list as an empty array`; `client-certificate-launch > hands over an empty list when nothing was completed` |
| Without assignment | `replay-runner-certificate > leaves an unassigned spawn without flag, debug blanks or stdin writes`; `I/composition/cli-replay-certificate > keeps an unassigned recording exactly as before`; scratch parity |
| Abort still works | `I/script-generation/certificate-script > still aborts on a line that arrives in the same chunk as the hand-off` |
| Order | `production-replay-server-trust > completes before the child is spawned` |
| Fail-fast skips completion | `client-certificate-launch > never completes for an expired certificate or a vault failure`; `certificate-services > refuses a replay whose certificate expired, before anything spawns` |
| Completion failure does not block | `client-certificate-launch > launches with an empty list when the completion rejects`; `production-replay-server-trust > keeps stderr empty and exits 0 when the completion rejects` |
| Both entry points | `production-replay-server-trust > hands the same origins and the same list to the TUI path and the command` |
| Missing intermediate fixed end to end | `E/server-trust/aia-chain-completion` (TUI and CLI accepted, plus the two controls) |

**script-generation (2 requirements, 8 scenarios)**

| Scenario | Test | Result |
|---|---|---|
| Union applied before launch | `U/script-generation/certificate-prelude > adds the handed-over intermediates to the default CA list`; `generate-script-certificate > reads the hand-off before anything opens a browser` | COMPLIANT |
| Empty extras | `certificate-prelude > calls setDefaultCACertificates once, with the default and system certificates for an empty list`; `> keeps the system roots in the default list even without extras` | COMPLIANT |
| Duplicates removed | `certificate-prelude > passes a certificate that is also in the system store once` | COMPLIANT |
| Trust failure is silent | `> stays silent for a malformed PEM...`, `> stays silent when setting the default list throws`, `> stays silent on a Node without the CA list API`, `> counts a throwing system list as empty` check "nothing printed" and "entries returned"; none checks that "Node's default list is unchanged" (W7) | PARTIAL |
| No trust data in text | `generate-script-certificate > names the CA list API but carries no certificate text, assigned or not` | COMPLIANT |
| No assignment unchanged | `U/script-generation/generate-script` goldens (unchanged since `14c8da6`); `generate-script-certificate > leaves an unassigned script without node:tls or the certificate prelude`; scratch parity | COMPLIANT |
| Missing field | `certificate-prelude > rejects a missing extraCaCertificates as a failed hand-off` | COMPLIANT |
| Wrong type | `certificate-prelude > rejects a non-array ...`, `> rejects a non-string entry ...` (same constant, payload-free `failHandoff` message that the existing "without echoing the payload" tests cover) | COMPLIANT |

**recording-capture (1 requirement, 9 scenarios)**: all COMPLIANT. Applied before launch: `recording-launch-server-trust > trusts the completed chains after completion and before the browser launches`, plus e2e "trusted during the session". Precondition failure: `U/composition/recording-certificate > never completes for an expired certificate / DEBUG / a certificate that cannot load`. Restored when the recording ends, on interruption, on discard and when launch fails: the four `recording-launch-server-trust > restores ...` tests. Completion failure does not block: `recording-certificate > carries an empty list when the completion rejects` (`isReady: true`). No certificate: `recording-launch-server-trust > never completes or trusts ...`, `certificate-services > keeps today's launch and sink when no certificate is chosen`, scratch parity. Nothing persisted: `recording-launch-server-trust > writes nothing of the completion to any saved file`.

**environment-setup (1 requirement, 5 scenarios)**: all COMPLIANT. `U/environment-setup/assert-supported-node` (rejects Node 20, 22.18.9 and 22.13.0; accepts 22.19.0), `run-cli-app` / `run-tui-app > refuses Node 22.18, below the CA list API`, `U/repository/community-files > README.md / CONTRIBUTING.md / bug_report.yml states the minimum` plus `engines >=22.19.0`. Windows spawn: the existing `I/environment-setup/patchright-browser-installation` and resolve-CLI tests.

**cli (1 requirement, 4 scenarios)**: all COMPLIANT. `production-replay-server-trust`: PEMs passed, stderr empty and exit 0; rejecting completion keeps stderr `''` and exit 0; a script that fails after an empty completion is reported like any other failure; no completion without a certificate. The e2e CLI run asserts stderr `''` and no `process` warning. A scratch run with the **real** completion against a refused IPv4 port, a refused IPv6 port, a plain-text server and `localhost` showed exit 0, stderr `''`, no `process.stderr` write, no warning and a hand-off list of `[]`.

**repository-quality (2 requirements, 23 scenarios)**

| Scenario | Test | Result |
|---|---|---|
| The 18 unchanged CI scenarios (secret and OIDC contract, automatic npm publication, release, quality job layout, one named step per gate, no repeated gate, jobs in parallel, title always checked, commits for human authors only, Dependabot PR, title edit, non-title edit, title not interpolated, full history only where needed, guards and permissions, any base branch and restart on push, version untouched, renamed checks) | `U/repository/workflows` (existing tests, all passing: secrets, guards, steps, `does not repeat *`, parallel jobs, title workflow, pins, release, dispatch), `release-impact-policy`. "Renamed checks break nothing" keeps its earlier runtime evidence (the ruleset query in the archived ci-quality-gates verify); this change does not touch it | COMPLIANT |
| Package job at the minimum | `workflows > runs on Linux at the minimum supported Node version` (22.19.0) | COMPLIANT |
| Publish build job at the minimum | `workflows > validates on the CA list Node and publishes on the OIDC Node` | COMPLIANT |
| Publish-only job unchanged | same test (22.14.0, not 22.19.0); `keeps the privileged jobs in the admin environment` | COMPLIANT |
| No job below the supported minimum runs package code | The package and `validate` jobs are asserted. The Quality and Test jobs (`ci.yml:41,135`, `node-version: 22`) are not; a static read confirms they use bare major `22` (W8) | PARTIAL |
| Security documentation: paragraph present | `community-files > SECURITY.md names the stores, the verified AIA intermediates and the guarantee`, `> has a threat row for AIA fetches with every limit` | COMPLIANT |

**Compliance summary**: 99/110 scenarios compliant, 10 partial, 1 untested, 0 failing. 11/18 requirements are fully compliant. The 7 that are not: Origin probe, AIA fetching and limits, Accepting a fetched intermediate, Server verification is never disabled, No secrets in the process, Prelude sets the CA list, and CI and automation.

### Security review of the chain walk (orchestrator focus 1)

| Check | Code | Evidence |
|---|---|---|
| CA flag | `isUsableIssuer` (`certificate-facts.ts:15`) reads `X509Certificate.ca` (`node-x509-certificate-inspector.ts:34`) | Mutants killed: CA flag ignored in the domain (3 tests fail), `isCa: true` in the adapter. Scratch: an intermediate with the same key and name but `CA:FALSE` is rejected |
| Validity window | inclusive `validFrom <= now <= validTo` | Strict-`<` and ignored-`validTo` mutants killed. Scratch: expired (2020-2021) and not-yet-valid (2090) intermediates with the same key are rejected |
| `checkIssued` + `verify`, direction | `subject.checkIssued(issuer) && subject.verify(issuer.publicKey)` (`:18`), called as `issuer.isIssuerOf(subject)` (`walk-issuer-chain.ts:42`) | A reversed-direction mutant is killed. **But** removing `verify` survives (W1). Scratch: a forged impostor (same name, **same SKID**, different key, signed by the trusted root) is rejected by the real code and **accepted** by that mutant. The scratch also shows that CA:TRUE without `keyCertSign` is rejected |
| Walk ends trusted | `isTrusted`: fingerprint in default+system, or a trusted root `isIssuerOf` it | A "keep fetched on untrusted end" mutant and a fingerprint-only mutant (13 fail) are killed. Scratch: an intermediate under an untrusted root with **the same name** as the trusted root is rejected (AKID mismatch), and so is a valid chain whose root is trusted nowhere |
| Loop detection | the `seen` set starts with the probed chain (`:59`, `:66`) | Correct in code. Removing it, or starting `seen` empty, survives the tests (W2); the hop limit still bounds the walk and the result is still `[]` |
| Hop limit | `hop === MAX_ISSUER_HOPS` returns `[]` | Both mutants killed |
| URL cap | `caIssuersUrls` filters, then takes the first 5 | Both the cap+1 and the slice-before-filter mutants are killed |
| Size cap | `content-length` check plus a streaming cap (`node-http-issuer-fetcher.ts:26,36`) | The combined mutant is killed. Each mechanism alone survives (W4). Scratch: an endless stream stops at the cap in 10 ms with a 400 ms timeout, and a non-numeric `content-length` with a 70 000-byte body returns null |
| Redirects, schemes, userinfo | `redirectTarget` re-checks every hop; at most 2 | Domain mutants killed (scheme 7 fail, userinfo 4 fail). The adapter-level bypass survives (W3). Scratch: a credentialed redirect to the same local server is **not followed** by the real code and sends no `Authorization`. The bypass mutant follows it and **sends `Authorization`**. Also refused: protocol-relative credentials, `data:`, `javascript:`, a missing `Location`, a 206 |
| Deadline | the 10 s `setTimeout` aborts the shared controller | A no-deadline mutant is killed. Scratch: headers followed by a stalled body end at the fetch timeout (406 ms of 400) |
| HTTPS keeps verification | `https.get` with no TLS overrides | The `rejectUnauthorized: false` mutant is killed |
| `rejectUnauthorized: false` only in the probe | `node-tls-chain-probe.ts:41` | `grep` over `src` and `scripts`: one hit. `NODE_TLS_REJECT_UNAUTHORIZED`: zero hits in `src`, `scripts` and `tests` |
| Probe safety | no client certificate, no data, servername only for DNS names | A "probe sends pfx" mutant and an "always servername" mutant are killed. Scratch: port 0, refused IPv6, a plain-text server and a silent server all resolve `[]` with no warning and empty stderr |

Partial-chain safety (design decision 5) was not tested directly. Node does not set OpenSSL's partial-chain flag by default, so an added intermediate is not a trust anchor. Even so, the walk never adds anything that fails the acceptance rules.

### Byte-identical behavior without a certificate (focus 2)

The same parity capture test ran in a scratch copy of `14c8da6` (`git archive`) and of HEAD, through `createProductionDeps` + `createAppServices`, with the real chain completion (no override), a fake spawner and a fake launcher:

- It captured the TUI replay spawn (`command`, `args`, `cwd`, `env`, stdin writes), the regenerated `script.mjs` bytes, the CLI replay (exit code, stdout, stderr, spawn, stdin), the recording launch options, `recording.json`, and `generateScript` of the BASIC, MULTI_TAB and HOSTILE goldens.
- After normalizing only the random profile-session UUIDs and the timestamps, both captures are **identical** (sha256 `f6230cc2...` for both).
- In HEAD: `tls.connect` 0 calls, `setDefaultCACertificates` 0, `getCACertificates` 0, `http.get` 0, `https.get` 0. The CA list is unchanged. The script has no `node:tls` and no `setDefaultCACertificates`. The spawn argv is only the script path, and stdin gets no hand-off.

### Silence (focus 3)

There is no `console` in `src`, and nothing in `src/server-trust` or `server-trust-wiring.ts` writes to `process.stdout` or `process.stderr`. `probeTarget` sets no servername for IPv4 or IPv6 hosts (`probe-target.test.ts`, the probe test `sets no server name for an IP host and prints no warning`, and the scratch runs). The CLI real-failure scratch run is described under cli above.

### Recording restore (focus 4)

`trustForLaunch` runs after the plan and before `launcher.launch`, and is folded into `Start.release` together with the plan release. The launch-failure `catch` restores only when `trust` already ran. The restore is idempotent twice over (`recording-launch.ts:79-97` and `trust-extra-certificates.ts:30-39`). These mutants were killed: no restore in the catch, a release without restore (3 fail), close without restore, trust before plan, skipping trust when the list is empty. One mutant survived: discard calling only the plan release, because discard also emits `isClosed`, which restores. That is equivalent, not a gap. The e2e checks the real list after stop with fingerprint sets.

### Prelude keeps the bundled roots (focus 5)

`trustServerChains` reads `default` and treats a failing `system` read as `[]`. It sets the union inside one `try`, so any throw leaves Node's list as it was. Node 22.23.1 is atomic: `setDefaultCACertificates([...148 roots, valid, malformed])` throws `ERR_OSSL_PEM_BAD_BASE64_DECODE` and the list keeps 148 certificates, with the valid extra not added. All seven prelude mutants were killed (array check, string check, system, union, outer catch, fatal system, call removed).

### Node 22.19.0 minimum (focus 6)

`MINIMUM_NODE` = `22.19.0`, `engines` = `>=22.19.0`, `ci.yml:187` = 22.19.0, `publish-npm.workflow.yml:150` = 22.19.0, README:18 and CONTRIBUTING:9 say "22.19 or newer", and the bug template placeholder is `v22.19.0`. `publish-npm.workflow.yml:259` stays at **22.14.0**. The other jobs use bare `22`. `git grep 22.13` outside `openspec/` returns only the tests that assert refusal or absence. Node 22.13.1 (local) has neither `getCACertificates` nor `setDefaultCACertificates`; 22.23.1 has both. No 22.19.0 binary was available locally (S5). The main specs in `openspec/specs/` still say 22.13, which the archive merge will update.

### Correctness (static evidence)

| Requirement | Status | Notes |
|---|---|---|
| Applies only with a client certificate | Implemented | Completion runs only inside `prepare` and `prepareRecordingCertificate`, after the refusals |
| Origin probe | Implemented | Synchronous read on `secureConnect` and on `error`; `isDone` guard |
| Completion only for an incomplete chain | Implemented | `isTrusted` is checked before any fetch |
| AIA fetching and limits | Implemented | All limits are present; `trust-limits.ts` has no magic numbers elsewhere |
| Accepting a fetched intermediate | Implemented | Order: usable, then issues; trusted end required |
| Failures silent | Implemented | Ports never reject; `completeQuietly` wraps both callers |
| Verification never disabled | Implemented | One `rejectUnauthorized: false`, in the probe |
| CA list while a certificate is used | Implemented | `default + system + extra`, applied even when the extras are empty |
| No secrets | Implemented | Ports carry origins, signals and public certificate bytes only |
| Replay, prelude, recording, CLI, Node pins, SECURITY.md | Implemented | See the matrices |

### Coherence (design)

| Decision | Followed? | Notes |
|---|---|---|
| 1 Home `src/server-trust`, composition is the only caller | Yes | Only `server-trust-wiring.ts` imports it |
| 2 Completion after unlock and expiry / after the load check | Yes | The "complete before the load check" mutant is killed |
| 3 Probe | Yes | |
| 4 Walk | Yes | |
| 6 Fetch | Yes | |
| 7 Parallelism and deadline | Yes | |
| 8 PEM budget 512 KiB | Yes | |
| 9 Hand-off field, version 1 | Yes | |
| 10 Prelude snippet | Yes | Matches the design text exactly |
| 11 Recording trust and restore | Yes | |
| 12 Silence | Yes | |
| 13 No shared type, depcruise unchanged, no `node:net` in the domain | Yes | `.dependency-cruiser*.json` are unchanged; the domain has no `node:` imports |
| 14 Node pins | Yes | |
| 15 Test trust of the root | Yes, with a recorded deviation | `ProductionOptions.serverTrust` was added (reconciliation note); there is no `trustStore` seam |
| 16 Fixtures on port 29391 | Yes | Only the e2e file binds it; the inspector test only reads the URL string |

### Recorded deviations (focus 10)

1. **The 503-page control in the e2e. Acceptable.** Verified: the control replay with completion stubbed to `[]` ends with `status: succeeded` (both steps done), so the replay status cannot show the difference. The test asserts the real observable, that the server accepted no client certificate, and the positive tests assert acceptance. The spec was reworded to match. This is pre-existing Patchright behavior, not something this change introduced (S2).
2. **The untestable synchronous TLS 1.2 read. Acceptable.** Confirmed: moving the error-path read behind `setImmediate` passes every probe test on Node 22.23.1. Dropping the error-path read does fail them, so the error path is exercised. Keeping the synchronous read as the contract is the safe choice.
3. **The test seams. Acceptable, with one note.** `ProductionOptions.serverTrust` follows the existing `launcher`, `keyStore` and `spawner` seams, and the e2e and integration tests use it. `createServerTrust(adapters?)` is never called with an argument, in production or in any test, so the parameter is unused flexibility (S3).
4. **The history rewrite of unpushed commits. Acceptable.** `origin/feat/certificate-vault` is an ancestor of HEAD (27 commits ahead), so no published commit was rewritten. No `refs/original` backup refs remain. The owner's banned words appear nowhere in the diff, the tracked tree or the commit messages of `2ed35b3^..HEAD` (0 hits each). AGENTS.md forbids only rewriting pushed commits.

The other deviations (test file locations, task 5.4 not applicable, the P0 full-suite claim) are documentation-only and acceptable.

### AGENTS.md rules (focus 7)

- Layers: `deps:check` is clean. The domain and application import no `node:` modules, adapters import only `node:tls`, `node:http`, `node:https` and `node:crypto`, and no feature imports another.
- Limits: `lint:strict` is clean with 0 warnings. ESLint enforces 40 lines per function, 300 per file (800 for tests), complexity 10, depth 3, 3 parameters and 3 nested callbacks. The largest changed source file has 240 lines and the largest changed test file 672.
- Naming, no `console` in `src`: clean. `headless: false` appears only in the ESLint fixture `tests/fixtures/lint/src/headed-browser.ts`, which predates this change.
- Tests are headless (`BROWSER_RECORDER_HEADLESS=1`, `isHeadless: true` in the e2e). They use `createMemoryKeyStore` and an isolated home, and run no real profile. Reading `getCACertificates('system')` reads public OS trust anchors only, never the vault's keystore entry, as documented in SECURITY.md.

### TDD Compliance

| Check | Result | Details |
|-------|--------|---------|
| TDD evidence reported | Yes | `apply-progress.md` "TDD cycle evidence" table, 23 rows |
| All tasks have tests | Yes | Every behavior task names a test file; 1.1 (constants) and 2.1 (ports) are type-only |
| RED confirmed (tests exist) | Yes | Every test file named in the table exists and ran |
| GREEN confirmed (tests pass) | Yes | 477/477 in the changed files, 5/5 e2e |
| Triangulation adequate | Partial | Every behavior has two or more cases, but mutation testing shows 4 scenarios whose tests pass for a different reason (W1-W4) |
| Safety net for modified files | Yes | Modified files list baselines (for example 20/20 prelude, 14/14 launch, 22 recording-certificate) |

**TDD Compliance**: 5/6 checks passed (triangulation partial).

### Test Layer Distribution (changed files)

| Layer | Tests | Files | Tools |
|-------|-------|-------|-------|
| Unit | 380 | 26 | Vitest 5.1 |
| Integration | 97 | 11 | Vitest, local TLS and HTTP servers on port 0 |
| E2E | 5 new (plus 2 modified files) | 3 | Vitest, headless Patchright, mTLS server, AIA server on 29391 |
| **Total** | **482** | **40** | |

### Changed File Coverage

| File | Line % | Branch % | Uncovered | Rating |
|------|--------|----------|-----------|--------|
| `src/server-trust/domain/*` (6 files) | 100 (ca-issuers 92.85) | 100 (ca-issuers 91.66) | `ca-issuers.ts:14` (JSON.parse catch) | Excellent |
| `src/server-trust/application/walk-issuer-chain.ts` | 95.45 | 100 | `:71` (unreachable fall-through) | Excellent |
| `src/server-trust/application/complete-server-chains.ts` | 100 | 87.5 | `:37` (inspect-null branch) | Excellent |
| `src/server-trust/application/trust-extra-certificates.ts` | 100 | 100 | | Excellent |
| `src/server-trust/adapters/node-http-issuer-fetcher.ts` | 100 | 96.29 | `:62` branch | Excellent |
| `src/server-trust/adapters/node-tls-chain-probe.ts` | 100 | 100 | | Excellent |
| `src/server-trust/adapters/node-tls-trust-store.ts` | 100 | 100 | | Excellent |
| `src/server-trust/adapters/node-x509-certificate-inspector.ts` | 93.33 | 100 | `:20` (throwing `checkIssued` catch) | Acceptable |
| `src/composition/server-trust-wiring.ts` | 90.9 | 100 | `:69` (unreachable outer catch) | Acceptable |
| `src/composition/recording-launch.ts` | 100 | 95.83 | `:66` | Excellent |
| `src/composition/create-production-services.ts` | 96.42 | 100 | `:101,123` (pre-existing) | Excellent |
| `client-certificate-launch.ts`, `recording-certificate.ts`, `create-app-services.ts`, `certificate-prelude.ts`, `certificate-handoff.ts`, `client-certificate.ts`, `minimum-node-version.ts` | 100 | 100 | | Excellent |

**Average changed-file line coverage**: 98.65% (23 files). Every file is at 80% or more.

### Assertion Quality

| File | Line | Assertion | Issue | Severity |
|------|------|-----------|-------|----------|
| `I/server-trust/node-x509-certificate-inspector.test.ts` | impostor test | `isIssuerOf(leaf)` is false for `aia-impostor.cer` | The fixture's SKID differs from the leaf's AKID, so `checkIssued` alone rejects it; the signature path is never what decides | WARNING (W1) |
| `U/server-trust/application/walk-issuer-chain.test.ts` | 184-212 | loop and self-issued tests resolve to `[]` | They pass through `isUsableIssuer` (a `CA:FALSE` leaf) and the hop limit, not through loop detection | WARNING (W2) |
| `I/server-trust/node-http-issuer-fetcher.test.ts` | 45, 134-141, 204-211 | `/to-credentials`, `u:p@127.0.0.1/i.cer` resolve to null | They target the closed port 80, so "refused" looks the same as "not followed" | WARNING (W3) |
| `I/server-trust/node-http-issuer-fetcher.test.ts` | 154-160 | streamed body resolves to null and the stream closes | The 200 ms timeout produces the same result without the cap | WARNING (W4) |
| `I/server-trust/node-tls-chain-probe.test.ts` | 130-160 | abort gives `[]` and the socket closes | With no abort listener, the default 5 s timeout produces the same result inside the 30 s test timeout | WARNING (W9) |

No tautologies, no ghost loops (the header loop in the fetcher test follows a `toHaveLength(2)`), and no smoke-only tests. Call-count assertions (`toHaveBeenCalledTimes`) are used only where "exactly once" is the specified behavior.

**Assertion quality**: 0 CRITICAL, 5 WARNING.

### Quality Metrics
**Linter**: No errors (`lint:strict`, 0 warnings)
**Type checker**: No errors (node, in-page and tests projects)

### Mutation testing (scratch copy, 61 mutants: 47 killed, 14 survived; of the survivors, 3 are equivalent (M27, M41, M56) and 1 is the documented undetectable deferral (M31))

| Area | Killed | Survived |
|---|---|---|
| Domain and walk (21) | 17 | M02 drop `verify`, M03 drop `checkIssued`, M14/M15 loop detection |
| Fetcher and probe (14) | 7 | M23 redirect check bypass, M25 streaming cap, M26 content-length cap, M27 non-200 (equivalent: `requestOnce` already nulls the body), M29 initial URL check, M31 deferred TLS 1.2 read (documented), M34 abort listener |
| Composition and recording (10) | 9 | M41 discard release (equivalent through `isClosed`) |
| Prelude and use cases (15) | 13 | M56 abort inside the timer (equivalent: aborted again after the race), M57 partially parseable probe chain |
| Combined size cap (1) | 1 | |

### Issues Found

**CRITICAL**

1. **"No caching across launches" is UNTESTED** (`specs/server-trust/spec.md`, requirement "AIA CA Issuers fetching and limits"). No test runs two completions for the same origin and checks that each probes and fetches. The code holds no state (`createServerTrust` builds new adapters on every call, `server-trust-wiring.ts:52-57`), and a scratch test that called `createServerTrust().complete([origin])` twice against the AIA fixtures recorded 2 fetches of `/intermediate.cer`. Strict TDD and the matrix rule still require a covering test. Fix: add a unit test in `complete-server-chains.test.ts` (or `server-trust-wiring.test.ts`) that runs two completions and expects two probe calls and two fetches.

**WARNING**

1. W1: the signature check is not proven by any test. Mutant M02 (`subject.checkIssued(issuer)` without `verify`, at `node-x509-certificate-inspector.ts:18`) passes all 113 server-trust tests, because `aia-impostor.cer` has its own SKID. A scratch impostor with the intermediate's subject **and SKID** but another key, signed by the trusted root, is rejected by the real code and accepted by M02. Add an impostor fixture with a forged SKID. The scenario "Name matches but signature does not" is PARTIAL.
2. W2: loop detection is not proven (`walk-issuer-chain.ts:59,66`). M14 and M15 survive: the loop test's looped-back certificate is `CA:FALSE`, and the self-issued case ends at the hop limit. The outcome is still safe, because the hop limit bounds the walk and a loop never ends trusted. Make the looped-back certificate a CA and assert the fetch count. "Issuer loop" is PARTIAL.
3. W3: the adapter's redirect and URL safety checks are not proven (`node-http-issuer-fetcher.ts:85,98`). M23 and M29 survive because the test targets `127.0.0.1:80`. Scratch: M23 follows a credentialed redirect and **sends `Authorization`**; the real code does not. Redirect to `${base}` with credentials and assert that no request with `authorization` arrived. "Redirect to a credentialed URL" is PARTIAL.
4. W4: the streaming 64 KiB cap is not proven (`node-http-issuer-fetcher.ts:36`). M25 survives because the 200 ms timeout ends the stream; the combined size-cap mutant is killed. Assert that the fetch ends well before the timeout, or count the bytes the server wrote. "Size cap" is PARTIAL.
5. W5: no source-scan test for `rejectUnauthorized: false` and `NODE_TLS_REJECT_UNAUTHORIZED` (scenario "Probe is the only unverified connection"). The `grep` is clean today, but nothing protects it from regressing. Add a repository test. PARTIAL.
6. W6: "Ports carry no secrets" has no test, only typecheck and the probe's no-certificate test. PARTIAL.
7. W7: the prelude "Trust failure is silent" tests do not assert that Node's default list is unchanged. Node 22.23.1 is atomic (shown in scratch), but the spec's outcome is not asserted. PARTIAL.
8. W8: "No job below the supported minimum runs package code": `workflows.test.ts` does not assert the Quality and Test jobs (`ci.yml:41,135`). PARTIAL.
9. W9: the probe abort test does not tell abort from the 5 s timeout. M34 survives (`node-tls-chain-probe.ts:67`). Assert a short elapsed time.
10. W10: "Already read chain not overwritten" (`node-tls-chain-probe.ts:55`) and "Self-signed untrusted leaf" (the browser-failure clause) are PARTIAL: the guard and the outcome exist, but no test provokes secure-then-error or a self-signed leaf end to end.
11. W11: triangulation in the strict-TDD sense is partial. Several tests pass for a reason other than the behavior they name (W1-W4, W9), so their RED could not have shown the named rule.

**SUGGESTION**

1. S1: M57 survives. `completeOrigin` drops the origin when one probed certificate fails to parse (`complete-server-chains.ts:53`), and no test covers it.
2. S2: document in README that, with Patchright, an incomplete server chain shows a 503 page while the replay reports success. The CLI scenario "Chain stays incomplete" (TLS error, exit 1) can be reached only with a fake script.
3. S3: remove the unused `adapters` parameter of `createServerTrust` (`server-trust-wiring.ts:49-57`), or use it in a test. Its outer `try/catch` in `trust` (`:66-70`) cannot be reached.
4. S4: the coverage gaps listed above are small and mostly defensive catches; there is nothing to do beyond W1-W4.
5. S5: no CI test job runs on 22.19.0 itself (the package job only runs the installed CLI's version command), so the exact minimum relies on the Node release notes.
6. S6: if `NODE_EXTRA_CA_CERTS` holds an intermediate, `isTrusted` treats it as an end point while OpenSSL (with no partial chain) would not. This affects completeness only, never safety.
7. S7: the main specs `openspec/specs/environment-setup` and `repository-quality` still say 22.13; the archive merge must apply the deltas.

### Verdict
FAIL

One spec scenario ("No caching across launches") has no covering test. The rest of the change is secure and correct, and its gates are green. Add that test and, ideally, close W1-W5. Then the change should pass with warnings.

## Re-verification (HEAD `6bd8d08`)

**Scope**: the remediation commits `94a43e7` (refactor: drop the unused `adapters` parameter of `createServerTrust`), `ad4baa4` (tests and fixtures) and `6bd8d08` (docs and this report), 23 files, +917/-56. Tasks are still 58/58. `package.json` is still 0.3.0. The three messages are Conventional Commits with no AI trailer, and the owner's banned words appear 0 times in the diff and in the messages. The worktree stayed clean and the `recordings/` mtimes did not change.

**Method**: every mutant ran in a `git archive HEAD` export in the scratchpad (`pnpm install --offline --frozen-lockfile --ignore-scripts`), one at a time, and the hash of the exported `src` tree was checked after each restore. Nothing was mutated in the worktree. `evidence_revision` is the sha256 of the gate log, the build log and the three mutant logs, concatenated.

### Gate run (worktree, once)

| Command | Exit | Result |
|---|---|---|
| `pnpm quality` | 1 | typecheck (node, in-page, tests) clean; `lint:strict` 0 warnings; Prettier clean; knip clean; depcruise "no dependency violations" (337 modules / 1026 deps, 694 modules / 2791 deps). Vitest: 310 files (307 passed, 1 failed, 2 skipped), 3416 tests (3408 passed, 1 failed, 7 skipped). 125 s. Log sha256 `ab150bd4...` |
| `pnpm build` (in the scratch export of the same HEAD, so the worktree stays untouched) | 0 | Log sha256 `a58a8ad1...` |
| `pnpm test:coverage` | not re-run | apply-progress records statements 98.18%, branches 94.84%, functions 98.2%, lines 98.96% |

The one failure is `I/recording-capture/certificate-request-detection > reports the origin of a start page that requires a certificate`. It waited the full 8 s for a `certificate-requested` signal (no `requestfailed`; server TLS errors `CERTIFICATE_UNKNOWN`, `ECONNRESET`, `PEER_DID_NOT_RETURN_A_CERTIFICATE`). The evidence says it is a load-dependent flake outside this change:

- The test file and `patchright-browser-session.ts` are unchanged since `2ed35b3`. The test drives `startPatchrightSession` directly with no certificate assigned, so no chain completion code is on its path.
- On the same bytes in the scratch export, the file passed 5 times out of 5 on its own and passed again in one full `vitest run` under full-suite load. That run's only 10 failures are tests that need `.git` (gitignore, `.gitattributes` binary marking, package resolution, release dry run), and all of them passed in the worktree run.
- The totals match apply-progress's green run (308 files, 3409 tests passed or failed).

Every non-skipped test therefore passed in at least one full run of the candidate bytes, but the declared gate run is red. The decision table maps a non-zero test command to CRITICAL (R-C1).

### Previous findings

Mutant counts are for the server-trust unit and integration tests plus the wiring and self-signed tests (125 tests), unless noted.

| Finding | Status | Evidence |
|---|---|---|
| CRITICAL "No caching across launches" | Closed | `U/server-trust/application/complete-server-chains > probes and fetches again on every completion, caching nothing across launches` runs two completions with the same deps and origin and expects 2 probes, 2 fetches and equal results, which matches the GIVEN/WHEN/THEN. A per-deps memo of the results, a memo of the probe only and a memo of the fetcher only each fail exactly this test (124/125). A session memo inside `createServerTrust` survives all 2957 unit and integration tests, but `E/server-trust/aia-chain-completion > adds nothing and sends no certificate when the root is trusted nowhere` kills it (the cached intermediate leaks into the later launch) |
| W1 signature | Closed | Dropping `&& subject.verify(issuer.publicKey)` fails only `refuses an impostor with the same name and the same key identifier: only the signature tells` |
| W2 loop | Closed | Dropping `seen.has` and starting `seen` empty each fail the two new walk tests (2 fetches, not the hop limit's 3; 1 fetch) |
| W3 redirects | Closed | Replacing `redirectTarget` with a plain `new URL` fails the `/to-credentials` and `/to-user-only` bystander tests. Removing the initial `isFetchableIssuerUrl` check fails `gives nothing for a URL it must not fetch` (the bystander is contacted). The `/to-ftp-bystander` case cannot tell the difference (Node's `http` refuses `ftp:` either way); the other two carry the proof |
| W4 streaming cap | Closed | Disabling the cap fails `stops reading a streamed body over 64 KiB long before the timeout` |
| W5 source scan | Closed | `U/repository/tls-verification` passes, and its regex self-check triangulates; not re-mutated here (apply-progress records 3 killed mutants) |
| W6 ports carry no secrets | Open, accepted | Unchanged; typecheck and the probe's no-certificate test only |
| W7 prelude list unchanged | Closed | The three failure tests compare the default list's fingerprint set before and after, with a non-empty baseline; passed; not re-mutated here |
| W8 CI Node | Closed | `workflows > keeps every ci.yml job and the publish validation at or above the minimum` checks the Quality, Test and Package jobs and the publish validation (4 versions) |
| W9 abort | Closed | Removing the abort listener fails the abort test (3 s probe timeout, 1.5 s bound) |
| W10a already read chain | Closed | Removing `if (isDone) return` fails both fake-socket tests |
| W10b self-signed leaf | Closed | A walk that keeps the probed leaf when no issuer is found fails 7 tests, including the new integration test and the new unit test |
| W11 triangulation | Closed | Follows from the rows above |
| S1 partial parse | Closed | Dropping `probed.length !== der.length` fails only the new test |
| S2 503 page docs | Done | README limits and SECURITY.md; one wording nit (R-S2) |
| S3 unused seam | Done | See "S3 guarantees" |
| S4-S7 | Unchanged | Informational, as before |

### S3 guarantees

`createServerTrust()` lost its parameter and the outer `try/catch` of `trust`.

- **Never rejects**: `adapt()` now runs inside the function that `completeQuietly` awaits inside its `try`, so even a throw while building the adapters resolves `[]`. Removing `completeQuietly` alone survives (equivalent: `completeServerChains` has its own outer catch). Removing both fails `server-trust-wiring > never rejects when the trust store throws` and `complete-server-chains > gives nothing when the default list cannot be read`. Covered.
- **No-op restore**: `createNodeTrustStore()` only builds an object, and `trustExtraCertificates` catches failures to read and to replace the list. Removing that catch fails `server-trust-wiring > returns a no-op restore for an empty list when the store throws` and two unit tests. Covered.
- Not covered, and not part of S3: the catch inside the returned restore (`trust-extra-certificates.ts:34-38`). Removing it passes all 312 server-trust and composition unit tests (R-S1).

### Spec delta changes

Only one spec line changed. "Self-signed untrusted leaf" now ends with "THEN nothing is kept and Node's CA list is unchanged, so the browser's own verification still decides (it is not testable without a browser)". This is acceptable and describes real behavior: both observable parts are tested (`I/composition/server-trust-self-signed` with the real probe and store, and `complete-server-chains > keeps nothing for a self-signed untrusted leaf without an issuer URL`), completion never writes the CA list, and nothing else disables verification. Two nits for the archive merge (R-S3): the parenthetical is a note about testing inside a THEN, and for certificate origins the chain check happens in Patchright's Node-side client-certificate connection (which is why the Node CA list matters at all). "The browser's own verification" is the shorthand the rest of the spec already uses, so it is consistent.

The README and SECURITY.md additions agree with design.md and the replay spec. Nit (R-S2): "the replay still reports success" is what the e2e proves for a recording that only opens a page and navigates; a recording whose later steps need the real page fails on those steps.

### New fixtures

- `aia-forged-root.pem`, `aia-forged-intermediate.cer`, `aia-forged-impostor.cer` and `aia-forged-leaf.cer` hold certificates only; no tracked fixture contains a PEM private key. The impostor has the intermediate's subject and SKID (`24:DD:52:54:...`) with a different public key, and the forged root signed both; the leaf's AKID is that SKID. Validity runs from 2026-12-04 to 2126-11-10, and no test checks it. The forged root's key is not committed, and the forged root is never added to a trust list (only `node-x509-certificate-inspector.test.ts` inspects it), so nothing in the repository can sign a certificate that any test or product path trusts.
- `selfsigned-server.p12` (password `test-selfsigned`) holds one self-signed `CN=localhost` leaf (`CA:FALSE`, SAN `localhost` and `127.0.0.1`) and that leaf's own key, encrypted with PBES2/AES-256. It is a throwaway server test key that is never trusted.
- The regeneration commands in `tests/fixtures/certificates/README.md` ran unchanged in the scratchpad with OpenSSL 3.6.2 (exit 0). They produced the same properties: the intermediate and the impostor share subject and SKID, `openssl verify` accepts the leaf under the intermediate and rejects it under the impostor with an RSA signature error, and the p12 holds a `CA:FALSE` self-signed leaf.
- `certificate-fixtures.test.ts` requires every `aia-*` file to be committed and named in the README. `selfsigned-server.p12` is documented but outside that check (minor; not raised).

### Updated compliance

109/110 scenarios are compliant and 1 is partial ("Ports carry no secrets", W6). 17/18 requirements are fully compliant; "No secrets in the process" stays partial. Every test named here passed in the gate run.

| Scenario | First verify | Now | Test |
|---|---|---|---|
| Already read chain not overwritten | PARTIAL | COMPLIANT | `U/server-trust/adapters/node-tls-chain-probe` (fake socket), 2 tests |
| Size cap | PARTIAL | COMPLIANT | `I/server-trust/node-http-issuer-fetcher > stops reading a streamed body over 64 KiB long before the timeout`, plus the content-length test |
| Redirect to a credentialed URL | PARTIAL | COMPLIANT | `... > never contacts the server a redirect %s names`, `... > follows a redirect to a clean URL and sends it no authorization` |
| No caching across launches | UNTESTED | COMPLIANT | `complete-server-chains > probes and fetches again on every completion, caching nothing across launches` |
| Issuer loop | PARTIAL | COMPLIANT | `walk-issuer-chain > stops at the second fetch when two CAs point at each other`, `> stops at the first fetch when a probed CA is served again as its own issuer` |
| Name matches but signature does not | PARTIAL | COMPLIANT | `node-x509-certificate-inspector > refuses an impostor with the same name and the same key identifier` |
| Self-signed untrusted leaf (reworded) | PARTIAL | COMPLIANT | `I/composition/server-trust-self-signed`; `complete-server-chains > keeps nothing for a self-signed untrusted leaf without an issuer URL` |
| Probe is the only unverified connection | PARTIAL | COMPLIANT | `U/repository/tls-verification` |
| Trust failure is silent | PARTIAL | COMPLIANT | the three prelude failure tests that keep the list |
| No job below the supported minimum runs package code | PARTIAL | COMPLIANT | `workflows > Node versions of the jobs that run package code` |

TDD compliance is now 6/6: triangulation is adequate, because every remediation test except W5 and W7 failed against its mutant in this re-verification, and apply-progress records those two.

### Issues (re-verification)

**CRITICAL**

1. R-C1: the gate run `pnpm quality` exited 1. Its only failure is the flaky `certificate-request-detection > reports the origin of a start page that requires a certificate` described above, which is outside this change and passes on the same bytes alone (5/5) and under full-suite load (1/1). This change needs no code change. One green `pnpm quality` run clears it. If it fails again, stabilize that test under `client-certificate-request-notice`: it is in the same pull request (`2ed35b3`), and lefthook and CI run it.

**WARNING**

1. W6 (unchanged, accepted in apply-progress): "Ports carry no secrets" is held only by typecheck and the probe's no-certificate test.

**SUGGESTION**

1. R-S1: no test covers the catch inside the restore that `trustExtraCertificates` returns. A restore whose `replaceDefaults` throws (with a working first replace) would make it observable.
2. R-S2: README "Incomplete server chains": say that the navigation does not fail, rather than that the replay always reports success.
3. R-S3: at the archive merge, drop the parenthetical from "Self-signed untrusted leaf" and consider naming Patchright's client-certificate connection instead of "the browser's own verification".
4. R-S4: the no-caching proof at the wiring layer is indirect (only the e2e kills a session memo in `createServerTrust`). A wiring test that completes twice against local servers would make it direct.
5. R-S5: the CI Node check covers `ci.yml` and the publish validation only. The other workflows use a bare `22`, which passes the rule today but is not checked.
6. S5-S7 from the first verification still apply.

### Verdict (re-verification)

FAIL

This is a FAIL on gate evidence only. The remediation is complete and correct: the first CRITICAL and W1-W5, W7-W11 and S1-S3 are closed, and every re-applied mutant is killed. The single `pnpm quality` run is red because of a flaky test outside this change. After one green `pnpm quality` run, the verdict is PASS WITH WARNINGS (W6 and the suggestions above).

## Final gate (HEAD `75b0921`)

The flaky detection test was reproduced once in four full `pnpm test` runs. Chromium ended the
client-certificate handshake with `net::ERR_SOCKET_NOT_CONNECTED` instead of the client-auth error,
which is not a certificate request by design. `75b0921` makes the detection tests (integration and
e2e) load the request again, at most three times, when the origin fails with another error. With the
classifier forced to `null`, all four detection tests still fail, so the retrigger cannot hide a
regression.

| Command | Exit | Result |
|---|---|---|
| `pnpm quality` | 0 | 3409 passed, 7 skipped (3416) |
| `pnpm test` (second full run) | 0 | 3409 passed, 7 skipped (3416) |
| `pnpm test:coverage` | 0 | statements 98.18, branches 94.84, functions 98.2, lines 98.96 |
| `pnpm build` | 0 | |

R-C1 is closed. The remaining items are W6 (accepted) and the suggestions above.

