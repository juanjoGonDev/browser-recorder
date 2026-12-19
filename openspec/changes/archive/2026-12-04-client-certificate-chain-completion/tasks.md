# Tasks: Client certificate chain completion

Single PR (commits land on the existing PR #22), one commit group per phase, no
review budget. Every behavior task is RED (a named failing test, seen failing
for the right reason) -> GREEN (minimum code, then a second case to
triangulate) -> REFACTOR (tests green). Type-only contract tasks are verified by
`pnpm typecheck`. Tests never open browser windows
(`BROWSER_RECORDER_HEADLESS=1`), never touch real profiles or the OS keystore,
and write nothing under `recordings/`. Limits: 40 lines per function, 300 per
source file (800 per test), 3 parameters, complexity 10, depth 3. Do not weaken
`.dependency-cruiser.json`. Tests live in `tests/unit|integration|e2e/<feature>/`;
every test is in a top-level `describe` named after the module, uses `it`, and
asserts real behavior. No version bump (0.3.0 is already in PR #22). Commits are
Conventional Commits in English, body lines at most 100 chars, no AI
attribution, never `--no-verify`. Builds on `client-certificate-request-notice`
(already on this branch): keep its `recording-launch.ts` shape (`Start`,
`present`, `saved`).

Marker `[P]` = may run in a parallel worktree after Phase 0 is merged. Unmarked
tasks are sequential. Where the design and a spec disagree, the design wins;
record it in apply-progress and fix the docs in Phase 11.

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | 3,000 - 4,200 (about 65% tests, support code and fixtures) |
| 400-line budget risk | High, but not applicable: AGENTS.md sets no review budget |
| Chained PRs recommended | No (single-pr, no budget; work packages are commit groups) |
| Delivery strategy | single-pr |
| Chain strategy | size-exception (not needed: AGENTS.md "No review budget") |

Decision needed before apply: No
Chained PRs recommended: No
Chain strategy: size-exception
400-line budget risk: High

### Suggested Work Units (commit groups inside PR #22)

| Unit | Goal | Commit | Focused test command | Rollback boundary |
|------|------|--------|----------------------|-------------------|
| P0 | Shared contract | `refactor: add the extra CA certificates hand-off field` | `pnpm typecheck && pnpm vitest run tests/unit/replay tests/unit/shared` | types and literals |
| P1 | Server-trust domain | `feat: add the server trust domain rules` | `pnpm vitest run tests/unit/server-trust/domain` | `src/server-trust/domain` |
| P2 | Use cases | `feat: complete server chains through AIA issuers` | `pnpm vitest run tests/unit/server-trust/application` | `src/server-trust/application` |
| P3 | Fixtures | `test: add the AIA certificate fixtures` | `pnpm vitest run tests/unit/repository` | `tests/fixtures`, `.gitattributes` |
| P4 | Adapters | `feat: add Node adapters for chain probing and issuer fetching` | `pnpm vitest run tests/integration/server-trust` | `src/server-trust/adapters` |
| P5 | Prelude | `feat: trust completed server chains in generated scripts` | `pnpm vitest run tests/unit/script-generation tests/unit/replay` | prelude, hand-off |
| P6 | Replay and wiring | `feat: complete server chains before a certificate replay` | `pnpm vitest run tests/unit/composition tests/unit/cli` | `src/composition` |
| P7 | Recording trust | `feat: trust completed chains during a certificate recording` | `pnpm vitest run tests/unit/composition` | `recording-launch.ts`, `recording-certificate.ts` |
| P8 | Node 22.19.0 | `chore: require Node 22.19.0 for the CA list API` | `pnpm vitest run tests/unit/environment-setup tests/unit/repository tests/unit/composition` | version pins |
| P9 | Docs | `docs: describe server chain completion and the Node minimum` | `pnpm vitest run tests/unit/repository` | docs |
| P10 | E2E | `test: cover chain completion against an mTLS server` | `pnpm vitest run tests/e2e/server-trust` | tests |
| P11-P12 | Reconcile, gate | `docs: reconcile chain completion specs with the design` | `pnpm quality && pnpm test:coverage && pnpm build` | docs |

## Phase 0: shared contract (own commit, main worktree, before anything else)

- [x] 0.1 RED `tests/unit/replay/certificate-handoff.test.ts` (or the existing hand-off serialization test): `serializeHandoffLine` of a hand-off with `extraCaCertificates: ["PEM-A", "PEM-B"]` carries both inside `certificate`, with `version` 1; a second case with `[]` serializes `"extraCaCertificates":[]`. GREEN: `src/shared/domain/client-certificate.ts` adds `readonly extraCaCertificates: readonly string[]` (required) and `src/replay/domain/certificate-handoff.ts` serializes it. Spec: replay "Spawn contract with a certificate".
- [x] 0.2 Update every test and support file that builds a `ClientCertificateHandoff` literal to add `extraCaCertificates: []` (grep `pfxBase64` under `tests/` and `src/`; the design lists the existing `createClientCertificateSource` and `prepareRecordingCertificate` call sites and `tests/support/app-services-rig.ts`). Compile-only change: assertions do not change.
- [x] 0.3 `pnpm typecheck` green; `pnpm test` green (no behavior change besides 0.1). Commit `refactor: add the extra CA certificates hand-off field`.

## Phase 1: server-trust domain, pure `[P]` (spec: server-trust)

Create `src/server-trust/domain/` with no Node import (decision 13); tests in `tests/unit/server-trust/domain/`.

- [x] 1.1 `trust-limits.ts`: constants `MAX_ISSUER_HOPS=3`, `MAX_ISSUER_URLS_PER_CERTIFICATE=5`, `PROBE_TIMEOUT_MS=5000`, `ISSUER_FETCH_TIMEOUT_MS=5000`, `MAX_ISSUER_REDIRECTS=2`, `MAX_ISSUER_BYTES=65536`, `COMPLETION_DEADLINE_MS=10000`, `MAX_EXTRA_CA_PEM_CHARS=524288`. Verified by typecheck and by the tasks that use them (no magic numbers anywhere else).
- [x] 1.2 RED `ca-issuers.test.ts` "caIssuersUrls": one URL, several URLs in order, an OCSP-only value gives `[]`, Node's JSON-quoted values (`"URI:\"http://x/ca.cer\""`), `ldap:` skipped, a URL with credentials skipped, `undefined` gives `[]`, and only the first 5 fetchable URLs of 7 are returned. GREEN `ca-issuers.ts`. Triangulate: a non-fetchable URL does not take one of the 5 slots.
- [x] 1.3 RED `issuer-url.test.ts` "isFetchableIssuerUrl" and "redirectTarget": `http:`/`https:` accepted, `ftp:`, `file:`, `ldap:`, garbage and credentialed URLs rejected; `redirectTarget` resolves a relative `Location`, returns `null` for `undefined`, an `ftp:` target and a credentialed target. GREEN `issuer-url.ts`.
- [x] 1.4 RED `probe-target.test.ts` "probeTarget": `https://a.test` gives port 443 and servername `a.test`; `https://a.test:8443` keeps 8443; `https://127.0.0.1:9` and `https://[::1]:9` give servername `null` and an unbracketed IPv6 host; `http://a.test` and garbage give `null`. GREEN `probe-target.ts` using the WHATWG `URL` canonical host, not `node:net`. Open risk handled here: **no servername for IP hosts** (an IP servername prints Node's RFC 6066 warning to stderr).
- [x] 1.5 RED `certificate-facts.test.ts` "isUsableIssuer": `isCa` false is refused; valid exactly at `validFrom` and exactly at `validTo` passes; one millisecond before `validFrom` and after `validTo` fails. GREEN `certificate-facts.ts` (`CertificateFacts`, `isUsableIssuer`).
- [x] 1.6 RED `extra-certificates.test.ts` "collectExtraCertificates" and "trustedUnion": dedupe across chains, whole chains kept in origin order, a chain that would overflow `MAX_EXTRA_CA_PEM_CHARS` is dropped whole while a later smaller chain still fits, empty input gives `[]`; `trustedUnion` keeps order and dedupes. GREEN `extra-certificates.ts`.
- [x] 1.7 REFACTOR: every function under 40 lines; `pnpm deps:check` (domain imports nothing outside the feature). Commit `feat: add the server trust domain rules`.

## Phase 2: application use cases with fakes (spec: server-trust)

Ports in `src/server-trust/application/ports/{chain-probe,issuer-fetcher,certificate-inspector,trust-store}.ts` (interfaces from the design). Tests in `tests/unit/server-trust/application/` with in-memory fakes.

- [x] 2.1 Ports (type-only; verified by typecheck and by the fakes in 2.2).
- [x] 2.2 RED `walk-issuer-chain.test.ts` "walkIssuerChain", one scenario each, using fake inspector facts and a fake fetcher: complete chain (last certificate trusted by fingerprint) makes zero fetches and returns `[]`; trusted because a trusted certificate `isIssuerOf` it; 1 hop and 2 hops return the fetched certificates; an issuer needing 4 hops returns `[]`; walk ends untrusted returns `[]` and discards fetched certificates; non-CA first URL then a good second URL; expired issuer skipped; a response that does not issue (`isIssuerOf` false) skipped, then the next URL tried; an AIA loop and a self-issued certificate fetched again end with `[]` (seen set starts with the probed chain). GREEN `walk-issuer-chain.ts`. Open risk handled here: **`subject.checkIssued(issuer)` / `subject.verify(issuer.publicKey)` direction** is decided in the inspector (task 4.5); here `isIssuerOf` is called as `trusted.isIssuerOf(subject)` and `isUsableIssuer` (the `isCa` flag) is checked separately from it, with a test where a CA-flagged response does not issue and one that issues is not a CA.
- [x] 2.3 RED `complete-server-chains.test.ts` "completeServerChains" (fake timers): no origins makes no probe and no store read; two origins start in parallel (both probes called before either resolves); PEMs are de-duplicated across origins; the 10 s deadline is armed with `setTimeout` in the use case, `vi.advanceTimersByTime(COMPLETION_DEADLINE_MS)` aborts the slow origin (its fake observes `signal.aborted`) and keeps the fast one's PEMs; ports that throw or reject never make the use case reject; `store.defaults()` throwing gives `[]`; `store.system()` throwing counts as `[]`; the PEM budget drops an overflowing chain. GREEN `complete-server-chains.ts` (one `AbortController`, trusted set built from default+system). Triangulate with a probe that returns nothing.
- [x] 2.4 RED `trust-extra-certificates.test.ts` "trustExtraCertificates": sets `defaults + extra` (order kept, compared as fingerprint sets); the returned restore resets the original list exactly once (a second call does nothing); `defaults()` throwing leaves the list alone and returns a no-op restore; `replaceDefaults` throwing leaves the list unchanged and restore is a no-op; empty `extra` still sets `default + system` (the spec requires the system roots even with no extras). GREEN `trust-extra-certificates.ts`.
- [x] 2.5 REFACTOR: split anything over 40 lines (walk helper per hop). Commit `feat: complete server chains through AIA issuers` (P1 and P2 may be one commit if they land together, but keep P1 green first).

## Phase 3: fixtures, regeneration README, `.gitattributes` `[P]` (decision 16)

Needed before the adapter integration tests of Phase 4.

- [x] 3.1 RED `tests/unit/repository/fixtures.test.ts` (or the existing repository test file): `.gitattributes` contains `*.cer binary`, and `tests/fixtures/certificates/README.md` mentions every `aia-*` file and port `29391`. GREEN: add the `.gitattributes` line and the README with the exact OpenSSL regeneration commands (36500 days, leaf SAN `localhost` and `127.0.0.1`, leaf-only `aia-server.p12`, impostor with the intermediate's subject and a different key, AIA URL `http://127.0.0.1:29391/intermediate.cer`, and how to regenerate with another port).
- [x] 3.2 Generate and commit `aia-root.pem`, `aia-intermediate.cer`, `aia-impostor.cer`, `aia-leaf.cer`, `aia-server.p12` with OpenSSL (a one-off, not run in tests). Verify each parses with `X509Certificate` in the Phase 4 inspector test (RED there is the proof they are valid).
- [x] 3.3 `tests/support/aia-server.ts`: `startAiaServer()` binds `AIA_PORT=29391` on `127.0.0.1`, serves `/intermediate.cer` (DER), `/impostor.cer`, `/missing` (404), records request count and headers, returns `close()`. Open risk handled here: **only one test file may bind 29391**; a comment names the e2e file as the sole user, and the fetcher/inspector integration tests use their own port-0 servers. Commit `test: add the AIA certificate fixtures`.

## Phase 4: Node adapters with integration tests (spec: server-trust "Origin probe", "AIA fetching and limits", "No secrets")

Tests in `tests/integration/server-trust/`, local servers on port 0 (never 29391), committed fixtures, timeouts injected, headless, no external host. `src/server-trust/adapters/`.

- [x] 4.1 RED `node-x509-certificate-inspector.test.ts`: CA flags (`aia-intermediate.cer` is a CA, `aia-leaf.cer` is not), `infoAccess` of the leaf holds the `29391` URL, `intermediate.isIssuerOf(leaf)` true, the impostor (same name, wrong key) `isIssuerOf(leaf)` false, DER and PEM both parse, garbage and PKCS#7 give `null`. GREEN `node-x509-certificate-inspector.ts`. Open risk handled here: **issuer direction** is `subject.checkIssued(issuer) && subject.verify(issuer.publicKey)` where `isIssuerOf(subject)` is called on the issuer; the test also asserts `leaf.isIssuerOf(intermediate)` is false, so a reversed call cannot pass. `isCa` is read from `X509Certificate.ca` separately.
- [x] 4.2 RED `node-tls-chain-probe.test.ts`, local mTLS server from `aia-server.p12` (leaf only) on port 0: TLS 1.3 returns the leaf (read on `secureConnect`); TLS 1.2 (`maxVersion: 'TLSv1.2'`, client-cert required so the handshake errors) still returns the leaf through the `error` path. Open risk handled here: **synchronous chain read in the TLS 1.2 error listener** (Node closes the handle in a microtask, so a deferred read gets nothing); the test fails if the read is moved behind `await` or `queueMicrotask`. GREEN `node-tls-chain-probe.ts` (walks `issuerCertificate` until a fingerprint repeats, leaf first, DER).
- [x] 4.3 Probe triangulation: refused port gives `[]`; a silent socket times out through the injected `PROBE_TIMEOUT_MS`; aborting the signal destroys the socket (server sees close) and gives `[]`; the server sees no client certificate; an IP host emits no `process` warning (spy on `process.on('warning')` and stderr) while a `localhost` run sets a servername; the promise never rejects.
- [x] 4.4 RED `node-http-issuer-fetcher.test.ts`: DER body, PEM body, 404 gives `null`, 2 redirects pass and 3 fail, a redirect to `ftp:` and to a credentialed URL fail, `content-length` over 64 KiB and a streamed body over 64 KiB (no `content-length`) both give `null` and close the connection, an injected timeout gives `null`, an https server with an untrusted certificate gives `null`, the request carries no `cookie` or `authorization` header and uses `agent:false`, abort gives `null`. GREEN `node-http-issuer-fetcher.ts` with `AbortSignal.any([run, timeout])`.
- [x] 4.5 RED `node-tls-trust-store.test.ts`: `defaults()` returns `tls.getCACertificates('default')`; `system()` returns an array (no assertion on its content); `replaceDefaults([...defaults, fixturePem])` then `defaults()` holds the fixture (compare as fingerprint sets, because Node de-duplicates); restore in `finally` (this runs in the worker thread only). GREEN `node-tls-trust-store.ts`. Open risk handled here: **certificate-set comparison** by SHA-256 fingerprint set, never by array equality or length.
- [x] 4.6 REFACTOR: adapter files under 300 lines, shared helper for abort wiring if duplicated; `pnpm deps:check` (only adapters import `node:*`). Commit `feat: add Node adapters for chain probing and issuer fetching`.

## Phase 5: script-generation prelude (spec: script-generation)

- [x] 5.1 RED `tests/unit/script-generation/certificate-prelude.test.ts` via `runNodeModule`: hand-off with a PEM in `extraCaCertificates` makes `tls.getCACertificates('default')` hold it after `readClientCertificates` (compare by fingerprint set); a second case with `[]` still returns the entries; unassigned goldens stay byte-identical. GREEN `src/script-generation/domain/certificate-prelude.ts`: `trustServerChains(extra)` per decision 10, called after the `createSecureContext` pre-check.
- [x] 5.2 RED hand-off validation: missing `extraCaCertificates`, a non-array, and an array with a non-string entry each fail the existing "did not hand over" failure with exit 1 before any browser starts; hand-off plus `abort` in one chunk leaves the `abort` line unread. GREEN `parseHandoff` strict array-of-strings check.
- [x] 5.3 RED silence: an invalid PEM, a throwing `setDefaultCACertificates` (stub `tls` wrapping the real one) and a missing `getCACertificates` (older Node) print nothing and the entries are still returned; `getCACertificates('system')` throwing counts as `[]`. GREEN try/catch structure of the design snippet.
- [x] 5.4 (not applicable: the recording runs in-process, covered by 7.2 and 7.4) Recording prelude check: a recording stub `tls` shows exactly one `setDefaultCACertificates` call, and before the launcher runs. Only if the recording prelude shares the code path; otherwise the equivalent test is task 7.x.
- [x] 5.5 REFACTOR: keep the generated prelude functions under 40 lines (they are template text but linted as written). Commit `feat: trust completed server chains in generated scripts`.

## Phase 6: replay hand-off and composition wiring, TUI and CLI (spec: replay, cli)

- [x] 6.1 `tests/support/fake-server-trust.ts`: a `ServerTrust` fake recording `complete` and `trust` calls, with configurable results (resolve, reject), and a `restore` counter. Needed by P6 and P7.
- [x] 6.2 RED `tests/unit/composition/client-certificate-launch.test.ts`: `completeChains` is called with the assignment origins only after a good unlock and expiry check, never for an unassigned recording, an expired certificate or a DEBUG refusal; its result lands in `handoff.extraCaCertificates`; a second case with `[]`; a rejecting `completeChains` yields `[]` and the launch goes on. GREEN `src/composition/client-certificate-launch.ts` (`completeChains` dep wrapped in `.catch(() => [])`).
- [x] 6.3 RED `tests/unit/composition/server-trust-wiring.test.ts`: `createServerTrust()` reads no CA store when built (spy on `tls.getCACertificates`); `complete` never rejects even when its dependencies throw; `trust([])` returns a no-op. GREEN `src/composition/server-trust-wiring.ts`.
- [x] 6.4 RED `tests/unit/composition/create-app-services.test.ts`: both certificate sources receive `completeChains` from `AppServicesDeps.serverTrust`; the assigned spawn's argv and env are unchanged (spawn snapshot, no new flag or variable). GREEN `create-app-services.ts`, `create-production-services.ts`; update `tests/support/app-services-rig.ts` to pass a fake `serverTrust`.
- [x] 6.5 RED CLI `tests/unit/cli/` and `tests/unit/composition/run-cli-app.test.ts`: `createProductionReplayCommandServices` completes chains (fake `serverTrust`), a rejecting completion keeps stderr `''` and exit code 0 for a passing replay; no certificate means no `complete` call. GREEN wiring in the CLI services. Open risk handled in 6.x: tests that build production deps with a certificate run the real probe, so their origins stay on `127.0.0.1`.
- [x] 6.6 REFACTOR and commit `feat: complete server chains before a certificate replay`.

## Phase 7: recording trust and restore on every exit path (spec: recording-capture)

Open risk: **function-size limits in `prepareRecordingCertificate` and `launchRecording`**. Plan the extraction before RED: move the unlock/expiry/load checks of `prepareRecordingCertificate` into `checkRecordingCertificate(...)` and the completion step into `completeRecordingChains(...)`; in `launchRecording` extract `trustForLaunch(deps, plan)` (returns a restore) and `releaseAll(planRelease, restore)` so `Start.release` stays one small function. Each extraction is done in REFACTOR with tests green.

- [x] 7.1 RED `tests/unit/composition/recording-certificate.test.ts`: `completeChains` called with `choice.origins` after the DEBUG guard, unlock, expiry and load check, never for a refused certificate; result in `handoff.extraCaCertificates`; a rejecting `completeChains` gives `[]`; no certificate gives no call. GREEN `src/composition/recording-certificate.ts`.
- [x] 7.2 RED `tests/unit/composition/recording-launch.test.ts` with the fake `ServerTrust`: `trust(extra)` is called after `createDraft` and the plan and before `launcher.launch` (call-order assertion), only for a certificate recording (the list is applied even when empty, so the system roots count); a recording without a certificate never calls `trust` or `complete`. GREEN `recording-launch.ts` (`serverTrust` dep).
- [x] 7.3 RED restore exactly once on each exit path, each a separate test with a restore counter: stop, discard, browser closed (`isClosed`), launch failure (the `catch` restores only when `trust` already ran; a failure before `trust`, such as a failed plan, calls no restore). Calling `Start.release` twice restores once. GREEN: fold the restore into `Start.release` with the plan release.
- [x] 7.4 RED `tests/unit/composition/server-trust-wiring.test.ts` additions: `trust` catches a throwing store and returns a no-op restore; `complete` adds `.catch(() => [])`. The recording prelude/launcher stub `tls` shows one `setDefaultCACertificates` call before `launcher.launch` (spec "Server trust completion for certificate recordings").
- [x] 7.5 REFACTOR: apply the planned extraction; check `recording-launch.ts` and `recording-certificate.ts` stay under 300 lines and every function under 40 (`pnpm lint:strict`). Commit `feat: trust completed chains during a certificate recording`.

## Phase 8: Node 22.19.0 minimum (decision 14; spec: environment-setup, repository-quality "CI and automation")

Open risk: **CI pins at 22.19.0, with the publish-only job staying at 22.14.0.** Change exactly the listed lines; do not touch `publish-npm.workflow.yml:259`.

- [x] 8.1 RED `tests/unit/environment-setup/assert-supported-node.test.ts`: 22.19.0 passes; 22.18.9 and 22.13.0 are refused; 24.x still passes. GREEN `src/environment-setup/domain/minimum-node-version.ts` `MINIMUM_NODE` and `package.json` `engines`.
- [x] 8.2 RED `tests/unit/composition/{run-tui-app,dispatch-entry,run-cli-app}.test.ts`: the supported-version fixtures that pass `22.13.0` use `22.19.0`, and each has a case where `22.18.0` is refused with the existing unsupported-Node message. GREEN: test fixtures, plus any hard-coded literal in `src/`.
- [x] 8.3 RED `tests/unit/repository/workflows.test.ts`: `ci.yml` pins 22.19.0 (line 187), the publish `validate` job pins 22.19.0 (`publish-npm.workflow.yml:150`), and the `publish` job (line 259) still pins 22.14.0. GREEN: edit the two workflow lines only.
- [x] 8.4 RED `tests/unit/repository/community-files.test.ts`: README (line 18), CONTRIBUTING (line 9) and `.github/ISSUE_TEMPLATE/bug_report.yml` state 22.19.0 and none still says the old minimum; SECURITY.md and AGENTS.md pin no Node version. GREEN: edit those files.
- [x] 8.5 `pnpm quality` for the touched areas. Commit `chore: require Node 22.19.0 for the CA list API` (body: `tls.getCACertificates` and `setDefaultCACertificates`).

## Phase 9: documentation (spec: repository-quality "Security documentation of server trust")

- [x] 9.1 RED `tests/unit/repository/community-files.test.ts`: SECURITY.md has the rewritten "Which authorities are trusted" (OS store plus AIA while a certificate is used), a threat row for AIA fetches (http(s) only, 64 KiB, 5 URLs, 3 hops, no credentials), and states server verification is never disabled; README no longer says `NODE_EXTRA_CA_CERTS` is needed for an intermediate and says it is needed only for an authority in neither list; AGENTS.md lists `server-trust` in the feature list. GREEN: edit `SECURITY.md`, `README.md` (assigned-script note), `AGENTS.md`.
- [x] 9.2 Dedupe check: no doc contains any of the three words the owner banned for this repository. Commit `docs: describe server chain completion and the Node minimum`.

## Phase 10: headless e2e (spec: all, scenario "replay with an omitted intermediate")

`tests/e2e/server-trust/aia-chain-completion.test.ts` is the only file that binds 29391 (via `tests/support/aia-server.ts`). Real composition, memory key store, `BROWSER_RECORDER_HEADLESS=1`, no real profile or OS keystore.

- [x] 10.1 RED: mTLS server (`tests/support/mtls-server.ts`) with leaf-only `aia-server.p12` and the AIA server on 29391. Decision 15 trust: `tls.setDefaultCACertificates([...defaults, aia-root.pem])` in the worker (restored in `afterAll`) and the wrapping spawner adds `NODE_EXTRA_CA_CERTS=aia-root.pem` for the child, as `mtls-replay.test.ts` does. TUI replay with an assigned certificate succeeds; the AIA server was hit; the captured in-memory hand-off holds exactly the intermediate (compare as a fingerprint set). GREEN: fix any wiring gap found.
- [x] 10.2 CLI replay of the same recording succeeds with stderr `''` and no `process` warning (IP host, no servername).
- [x] 10.3 Control: with the root left out of the parent's list (and no `NODE_EXTRA_CA_CERTS`), the replay fails (no completion without a trusted root) and the captured hand-off list is `[]`. This must fail without completion where feasible: also run the replay with `serverTrust.complete` stubbed to `[]` and assert it fails against the same server, proving the intermediate is what makes it pass.
- [x] 10.4 Headless recording with the certificate loads the page; the intermediate is in `tls.getCACertificates('default')` during the session and gone after stop (fingerprint-set comparison). Tests never open a window (no `headless: false`); skipped unless headless Chromium is available.
- [x] 10.5 Commit `test: cover chain completion against an mTLS server`.

## Phase 11: spec and design reconciliation

- [x] 11.1 Compare each `specs/**/spec.md` scenario with the implemented tests; where a spec disagrees with a design name or contract, edit the spec to the design's names and note it in apply-progress (design wins for frozen contracts).
- [x] 11.2 Update `design.md` for anything that changed during apply (file names, final signatures); tick resolved Open Questions.
- [x] 11.3 Commit `docs: reconcile chain completion specs with the design`.

## Phase 12: final gate

- [x] 12.1 `pnpm quality` (`typecheck`, `lint:strict`, `format:check`, `deadcode`, `deps:check`, `test`); run `pnpm format` first if needed.
- [x] 12.2 `pnpm test:coverage` (thresholds hold) and `pnpm build`.
- [x] 12.3 Confirm `package.json` `version` is still 0.3.0 and no stray `recordings/` or fixtures with secrets are staged. Push only when the owner asks.

## Dependency summary

P0 first, alone. P1 `[P]`, P3 `[P]` and P8 can follow in parallel worktrees after P0. P2 needs P1. P4 needs P1 (domain), P2 (ports) and P3 (fixtures). P5 needs P0. P6 needs P2, P5. P7 needs P2, P6 (shared fake and wiring). P9 needs P8. P10 needs P3 to P7 and P8 (Node 22.19.0 for the CA API). P11 and P12 are last.
