# Design: Client certificate chain completion

## Technical Approach

A new feature, `src/server-trust/`, probes the assigned origins, follows AIA
"CA Issuers" URLs when a server omits its intermediates, and returns the PEMs
that complete each chain. Only `src/composition/` calls it, and only when a
certificate is in use:

- **Replay (TUI and CLI):** completion runs inside
  `createClientCertificateSource().handoffFor`, which both paths already share.
  The PEMs travel in the existing stdin hand-off line. The prelude makes Node's
  default CA list `default + system + PEMs` before launch.
- **Recording:** completion runs inside `prepareRecordingCertificate`.
  `recording-launch.ts` applies the same union in-process before the launcher
  runs, and restores the previous list when the session ends.

Without a certificate, nothing changes: there is no probe, the script bytes are
the same and the spawn is the same. `createServerTrust()` does no work when it
is built: it reads no CA store until a certificate launch calls it. Every
completion failure is silent and non-fatal. This design builds on `client-certificate-request-notice`, which
lands first: it keeps that change's `recording-launch.ts` shape (`Start`,
`present`, `saved`).

## Architecture Decisions

| # | Decision | Choice | Rejected (why) |
|---|---|---|---|
| 1 | Home | Feature `src/server-trust/` (`domain/`, `application/` + `ports/`, `adapters/`). Composition is the only caller | Inside `certificate-vault` (key custody is a different reason to change); inside `replay` (recording needs it too, and features never import each other) |
| 2 | Where completion runs | After unlock and the expiry check, before planning: `client-certificate-launch.ts` `prepare` (replay) and `prepareRecordingCertificate` after the load check (recording). A refused certificate never probes | In `launch-replay.ts` (the recording path would need a second hook); in the child (network code in every script) |
| 3 | Probe | `tls.connect({host, port, rejectUnauthorized:false, servername?})` with no client certificate. `servername` is set only for DNS names, because an IP would print Node's RFC 6066 deprecation warning to stderr. The chain is read on `secureConnect` (TLS 1.3), or in the `error` handler if it was not read yet (TLS 1.2), synchronously: Node closes the handle in a microtask after a handshake error, so a deferred read gets nothing. It follows `issuerCertificate` until a fingerprint repeats, then returns DER, leaf first. Timeout 5 s, plus abort; the socket is always destroyed | `https.request` (an mTLS server fails before any response) |
| 4 | Walk | Start from the last certificate the server sent. **Trusted** = its fingerprint is in default+system, or a trusted certificate `isIssuerOf` it. Otherwise try the first 5 fetchable `CA Issuers - URI` values in order (Chromium's per-certificate cap) and accept the first response that is a CA, valid now, and `checkIssued` + `verify` against the current certificate; a rejected response only moves on to the next URL. Up to 3 hops. The result is the fetched certificates only if the walk ends trusted, else `[]`. The seen set starts with the probed chain, so a repeated fingerprint (an AIA loop, or a self-issued certificate fetched again) ends the walk with `[]` | Adding fetched certificates without reaching a trusted issuer |
| 5 | Why the trust is safe | Node never sets OpenSSL's partial-chain flag, so an added intermediate is not an anchor: verification still has to reach a trusted self-signed root, and OpenSSL still checks names, validity and constraints | — |
| 6 | Fetch | `node:http`/`node:https` GET with `agent:false` and no cookies or auth headers. Only `http:`/`https:` URLs without credentials, re-checked on each of at most 2 redirects. Status 200 only. 64 KiB cap (checked on `content-length` and while streaming). 5 s for the whole fetch, through `AbortSignal.any([run, timeout])`. HTTPS uses normal verification. DER or PEM parses through `X509Certificate`; PKCS#7 fails to parse and is skipped | Global `fetch` (the orchestrator chose `node:http(s)`; the streaming cap is simpler) |
| 7 | Parallelism | All origins run at once under one `AbortController` with a 10 s deadline, armed with `setTimeout` in the use case (not `AbortSignal.timeout`, which fake timers do not control). Origins that finish in time are kept; pending ones are aborted, so their sockets close. Nothing is cached | Sequential probing (up to 32 × 5 s) |
| 8 | PEM budget | De-duplicated output, whole chains in origin order, at most 512 KiB of PEM text (`MAX_EXTRA_CA_PEM_CHARS`). A chain that would overflow is dropped. With a 1 MiB pfx (1.33 MiB base64), the line stays under the prelude's 2 MiB cap | Raising `HANDOFF_MAX_BYTES` (a bigger prelude change) |
| 9 | Hand-off | `ClientCertificateHandoff.extraCaCertificates: readonly string[]` is required and serialized inside `certificate`; `version` stays 1 (unreleased). The prelude accepts only an array of strings; anything else is the existing hand-off failure. Recording carries the same field, which the Patchright launcher ignores | A replay-only field (two shapes for one meaning) |
| 10 | Prelude | `trustServerChains(handoff.extraCaCertificates)` runs in `readClientCertificates` after the `createSecureContext` pre-check. Nothing changes if `getCACertificates('default')` throws; a `system` failure counts as `[]`; a `setDefaultCACertificates` failure is swallowed. On an older Node running the script standalone, it is a silent no-op. `tls` is already imported only on the certificate path | — |
| 11 | Recording trust | `serverTrust.trust(pems)` captures `getCACertificates('default')`, then sets the union. It runs only for a certificate recording, after the plan and just before `launcher.launch`, and returns an idempotent `restore`, folded into `Start.release` with the plan release: stop, discard, `isClosed`, and the launch-failure `catch` (which restores only when `trust` already ran) | Leaving the list for the process lifetime |
| 12 | Silence | No logging anywhere. Ports never reject. `ServerTrust.complete` adds `.catch(() => [])`, and `trust` catches everything. The callers (`prepare` and `prepareRecordingCertificate`) also turn a rejected `completeChains` into `[]`, so a rejecting fake behaves like a silent failure (the replay, recording and CLI specs test it that way) | Warnings (the CLI spec requires empty stderr) |
| 13 | Shared kernel, rules | No new shared type: server-trust exchanges only origins and PEM strings with composition. `.dependency-cruiser.json` is unchanged: its rules match `^src/([^/]+)/` generically, so `src/server-trust/` is covered with no registration. The domain imports no Node module: `probeTarget` tells an IP from the WHATWG `URL` canonical host (bracketed IPv6, dotted-quad IPv4), not with `node:net` | A shared `ServerTrust` type (only composition uses it) |
| 14 | Node 22.19.0 | `MINIMUM_NODE`, `engines`, `ci.yml:187`, `publish-npm.workflow.yml:150`, README:18, CONTRIBUTING:9 and the bug template change, with the tests that assert them (File Changes). `publish-npm.workflow.yml:259` stays at 22.14.0. SECURITY.md and AGENTS.md pin no Node version | — |
| 15 | Test trust of the root | The e2e adds `aia-root.pem` to its own worker's default list (`tls.setDefaultCACertificates`, which is per thread, restored in `afterAll`), and the wrapping spawner adds `NODE_EXTRA_CA_CERTS=aia-root.pem` for the child, as `mtls-replay.test.ts` does | A `ProductionOptions.trustStore` seam (a production seam for tests only; the restore would keep the fake list) |
| 16 | Fixtures | Committed, OpenSSL-generated, with an AIA URL pointing at the fixed port `127.0.0.1:29391`. Exactly one test file binds that port. It is below every default ephemeral range (Linux 32768–60999, macOS and Windows 49152–65535), so no port-0 server or outbound source port in a parallel Vitest worker can ever take it | Generating at test time (`openssl` may be absent on Windows CI; Node cannot sign certificates without a new dev dependency); a port inside an ephemeral range such as 47391 (a parallel worker's port-0 bind could take it on Linux) |

## Data Flow

    Replay (TUI Composition.startReplay | CLI createProductionReplayCommandServices)
      launchReplay -> regenerateScript -> handoffFor(recording)
        unassigned -> null (no probe)
        assigned   -> unlockForUse -> expiry check
                   -> serverTrust.complete(assignment.origins)   [<=10 s, silent]
                   -> handoff {label, pfxBase64, passphrase, origins, extraCaCertificates}
      -> planReplay -> startReplay: spawn [--openssl-legacy-provider, script]
      -> stdin line 1 (serializeHandoffLine)
    script: readHandoffLine -> parseHandoff -> createSecureContext pre-check
      -> trustServerChains(extra) -> openContext(withClientCertificates(...))

    completeServerChains(origins)
      trusted = inspect(store.defaults() + store.system())
      per origin, in parallel:   probe.peerChain -> inspect -> walk
        walk: trusted? stop | caIssuersUrls (<=5) -> fetcher.fetch -> inspect
              -> isUsableIssuer && isIssuerOf -> next hop (<=3)
      deadline 10 s -> abort pending -> collectExtraCertificates (dedupe, budget)

    Recording
      prepareRecordingCertificate: DEBUG guard -> unlock -> expiry -> load check
        -> serverTrust.complete(choice.origins) -> handoff.extraCaCertificates
      -> createDraft -> plan -> restore = serverTrust.trust(extra)
      -> launcher.launch ... stop | discard | browser closed | failure -> restore()

## File Changes

| File | Action | Description |
|---|---|---|
| `src/server-trust/domain/trust-limits.ts` | Create | `MAX_ISSUER_HOPS=3`, `MAX_ISSUER_URLS_PER_CERTIFICATE=5`, `PROBE_TIMEOUT_MS=5000`, `ISSUER_FETCH_TIMEOUT_MS=5000`, `MAX_ISSUER_REDIRECTS=2`, `MAX_ISSUER_BYTES=65536`, `COMPLETION_DEADLINE_MS=10000`, `MAX_EXTRA_CA_PEM_CHARS=524288` |
| `src/server-trust/domain/{certificate-facts,ca-issuers,issuer-url,probe-target,extra-certificates}.ts` | Create | Facts and `isUsableIssuer`; `caIssuersUrls` (handles Node's JSON-quoted values); `isFetchableIssuerUrl`, `redirectTarget`; `probeTarget`; `collectExtraCertificates`, `trustedUnion` |
| `src/server-trust/application/ports/{chain-probe,issuer-fetcher,certificate-inspector,trust-store}.ts` | Create | Ports |
| `src/server-trust/application/{complete-server-chains,walk-issuer-chain,trust-extra-certificates}.ts` | Create | Use cases |
| `src/server-trust/adapters/{node-tls-chain-probe,node-http-issuer-fetcher,node-x509-certificate-inspector,node-tls-trust-store}.ts` | Create | Node IO; the timeouts can be injected for tests |
| `src/composition/server-trust-wiring.ts` | Create | `createServerTrust(): ServerTrust` |
| `src/composition/{client-certificate-launch,recording-certificate}.ts` | Modify | `completeChains` dep; the hand-off gets the PEMs |
| `src/composition/recording-launch.ts` | Modify | `serverTrust` dep; trust before launch; `Start.release` restores |
| `src/composition/{create-app-services,create-production-services}.ts` | Modify | `AppServicesDeps.serverTrust`; both certificate sources receive `completeChains` |
| `src/shared/domain/client-certificate.ts`, `src/replay/domain/certificate-handoff.ts` | Modify | Field, and its serialization |
| `src/script-generation/domain/certificate-prelude.ts` | Modify | Parse and apply (decision 10); `generate-script.ts` unchanged |
| `src/environment-setup/domain/minimum-node-version.ts`, `package.json`, `.github/workflows/{ci,publish-npm.workflow}.yml`, `.github/ISSUE_TEMPLATE/bug_report.yml` | Modify | 22.19.0 |
| `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `AGENTS.md` | Modify | Node version (README, CONTRIBUTING); rewrite "Which authorities are trusted" (OS store plus AIA while a certificate is used) and README's `NODE_EXTRA_CA_CERTS` sentence under the assigned-script note (needed only for an authority in neither list); a threat row for AIA fetches; `server-trust` in the feature list |
| `tests/fixtures/certificates/{aia-root.pem,aia-intermediate.cer,aia-impostor.cer,aia-leaf.cer,aia-server.p12}`, `README.md`; `.gitattributes` | Create/Modify | The AIA set and its regeneration commands (36500 days, leaf SAN `localhost` and `127.0.0.1`, leaf-only `aia-server.p12`); `*.cer binary` |
| `tests/support/{aia-server,fake-server-trust}.ts`; `tests/support/app-services-rig.ts`, existing `createClientCertificateSource` and `prepareRecordingCertificate` call sites in tests; every test that builds a `ClientCertificateHandoff` literal | Create/Modify | The AIA HTTP server (`AIA_PORT=29391`); a fake that records calls; the new deps; `extraCaCertificates: []` |
| `tests/support/{tls-endpoint,fake-certificates}.ts`; `tests/unit/repository/certificate-fixtures.test.ts`; `tests/integration/composition/production-replay-server-trust.test.ts`; `tests/unit/composition/recording-launch-server-trust.test.ts` | Create | Added during apply: a port-0 TLS server for the probe tests, name-based fake certificates for the walk, the fixtures check, and the composition tests that exercise the CLI path and the recording order without the network |
| `tests/unit/environment-setup/assert-supported-node.test.ts`, `tests/unit/repository/{community-files,workflows}.test.ts`, `tests/unit/composition/{run-tui-app,dispatch-entry,run-cli-app}.test.ts` | Modify | Pins move to 22.19.0 (22.18.x is refused); `workflows` also asserts the publish `validate` job at 22.19.0 and keeps the `publish` job at 22.14.0; the composition tests pass `22.13.0` as a supported version today and must use 22.19.0 |

## Reconciliation notes (from apply)

- `createServerTrust(adapters?)` takes optional adapter overrides, and `completeQuietly(complete, origins)` is exported from `server-trust-wiring.ts`; both `prepare` and `prepareRecordingCertificate` use it so a throwing or rejecting `completeChains` is the same silent `[]`.
- `ProductionOptions.serverTrust` replaces the whole `ServerTrust` for tests (like `launcher`, `keyStore` and `spawner`). Decision 15 still holds: there is no `trustStore` seam.
- `trustExtraCertificates` and the recording path apply `default + system + extra` even when `extra` is empty, as the spec requires (the system roots must count); the tasks text that said "empty extra makes no call" was wrong.
- The TLS 1.2 probe reads the chain synchronously in the `error` listener. On Node 22.23.1 the handle is still readable one tick later, so no test can tell a deferred read from a synchronous one; the synchronous read stays as the documented contract.
- Patchright answers a failed server chain check with a 503 page, so a replay still ends as succeeded. The e2e therefore observes the client certificate reaching the server (`accepted`), not the replay status.
- `ChainCompletionDeps.store` is `Pick<TrustStore, 'defaults' | 'system'>`; `ServerTrustAdapters.store` is the full `TrustStore` because the recording path also replaces the list.

## Interfaces / Contracts

```ts
// shared/domain/client-certificate.ts
interface ClientCertificateHandoff { /* label, pfxBase64, passphrase, origins */ readonly extraCaCertificates: readonly string[] }
// hand-off line: {"version":1,"certificate":{"label","pfx","passphrase","origins":[...],"extraCaCertificates":[PEM...]}}\n

// server-trust/domain
interface CertificateFacts { readonly fingerprint256: string; readonly isCa: boolean; readonly validFrom: Date;
  readonly validTo: Date; readonly infoAccess: string | undefined; readonly pem: string }
function isUsableIssuer(facts: CertificateFacts, now: Date): boolean;      // isCa && validFrom <= now <= validTo
function caIssuersUrls(infoAccess: string | undefined): readonly string[]; // filtered by isFetchableIssuerUrl, first 5
function isFetchableIssuerUrl(url: string): boolean;
function redirectTarget(from: string, location: string | undefined): string | null;
interface ProbeTarget { readonly host: string; readonly port: number; readonly servername: string | null }
function probeTarget(origin: string): ProbeTarget | null;                  // IPv6 unbracketed; IP -> servername null
function collectExtraCertificates(chains: readonly (readonly string[])[]): readonly string[];
function trustedUnion(...lists: readonly (readonly string[])[]): readonly string[]; // order kept, deduped

// server-trust/application/ports
interface ChainProbe { peerChain(origin: string, signal: AbortSignal): Promise<readonly Uint8Array[]> } // never rejects
interface IssuerFetcher { fetch(url: string, signal: AbortSignal): Promise<Uint8Array | null> }        // never rejects
interface InspectedCertificate { readonly facts: CertificateFacts; isIssuerOf(subject: InspectedCertificate): boolean }
interface CertificateInspector { inspect(encoded: Uint8Array | string): InspectedCertificate | null }
interface TrustStore { defaults(): readonly string[]; system(): readonly string[]; replaceDefaults(pems: readonly string[]): void }

// server-trust/application
interface ChainCompletionDeps { readonly probe: ChainProbe; readonly fetcher: IssuerFetcher;
  readonly inspector: CertificateInspector; readonly store: Pick<TrustStore, 'defaults' | 'system'>; readonly now: () => Date }
function completeServerChains(deps: ChainCompletionDeps, origins: readonly string[]): Promise<readonly string[]>;
function trustExtraCertificates(store: TrustStore, extra: readonly string[]): () => void; // idempotent restore

// composition/server-trust-wiring.ts (properties, not methods, so they can be passed unbound)
interface ServerTrust {
  readonly complete: (origins: readonly string[]) => Promise<readonly string[]>;
  readonly trust: (extra: readonly string[]) => () => void;
}
// ClientCertificateLaunchDeps.completeChains, RecordingCertificateDeps.completeChains: ServerTrust['complete']
// AppServicesDeps.serverTrust, RecordingLaunchDeps.serverTrust: ServerTrust
```

Prelude addition (non-obvious, so shown):

```js
function trustServerChains(extra) {
  try {
    const base = tls.getCACertificates('default');
    let system = [];
    try { system = tls.getCACertificates('system'); } catch {}
    tls.setDefaultCACertificates([...new Set([...base, ...system, ...extra])]);
  } catch {}
}
```

## Error Handling

Every row is silent: nothing is printed and the launch goes on.

| Failure | Result |
|---|---|
| Origin unparseable; TCP, TLS or timeout failure; nothing readable | No chain for that origin |
| No AIA; a URL past the fifth; a non-http(s) URL or one with credentials; non-200; more than 2 redirects; over 64 KiB; 5 s timeout; PKCS#7 or garbage | That URL is skipped; with no URL left, `[]` for the origin |
| Not a CA, outside its validity window, not the issuer, bad signature | That response is skipped and the next URL is tried |
| No URL of a certificate left, a loop, more than 3 hops, ends untrusted | `[]` for the origin |
| 10 s deadline | Finished origins are kept; pending ones are aborted |
| `defaults()` throws | Completion returns `[]`; `trust` does nothing and returns a no-op restore |
| `system()` throws / `replaceDefaults` throws | Counted as `[]` / the list is unchanged and restore is a no-op |
| Hand-off without a valid `extraCaCertificates` | The existing "did not hand over" failure and exit 1, before any browser starts (a protocol error, not a trust failure) |

## Testing Strategy

Strict TDD: every row starts RED. Tests are headless; nothing touches an external host.
Unit tests use a fake `TrustStore`. The real store only reads Node's lists
(`getCACertificates('system')` reads public trust anchors, never the vault's
keystore entry), and no test asserts on the OS store's content. CA lists are
compared as sets of fingerprints, because Node de-duplicates on every set.
A test that builds production deps with a certificate runs the real probe, so
its origins stay on `127.0.0.1` (as `mtls-replay` and the legacy CLI test do).

| Layer | What | Approach |
|---|---|---|
| Unit, domain | `caIssuersUrls` (one or several URLs, OCSP ignored, JSON-quoted values, `ldap:`, credentials, `undefined`, only the first 5 fetchable); `redirectTarget`; `probeTarget` (443 default, IPv4 and IPv6 without servername, DNS with servername, non-https gives null); `isUsableIssuer` at the `validFrom` and `validTo` boundaries; dedupe; budget (whole chain dropped, origin order kept) | Pure tables |
| Unit, application | Walk: complete chain makes no fetch; 1 and 2 hops; 4 needed gives `[]`; untrusted end; non-CA then a good second URL; expired; non-issuing; loop; trusted by fingerprint. Use case: no origins means no probe; origins start in parallel; dedupe across origins; the deadline aborts the slow origin and keeps the fast one; throwing ports never reject. Trust: union order, restore exactly once, failures leave the list alone | Fakes, `vi.useFakeTimers` |
| Unit, composition | `completeChains` called with the assignment origins only after a good unlock (not for unassigned, expired or a DEBUG refusal); the result reaches the hand-off; a rejecting `completeChains` gives `[]`; recording: `trust` before `launcher.launch`, restore once on stop, discard, close and launch failure, never without a certificate; the assigned spawn's argv and env are unchanged | Fake `ServerTrust`, spy spawner |
| Unit, prelude | The default list holds the hand-off PEM after `readClientCertificates`; an empty list still works; a missing field or a non-string entry fails the hand-off; an invalid PEM, a throwing `setDefaultCACertificates` or a missing `getCACertificates` is silent and the entries are still returned; a recording stub `tls` (wrapping the real one) shows one `setDefaultCACertificates` call before the launcher. Unassigned goldens unchanged. Node-version and repository tests move to 22.19.0 | `runNodeModule` |
| Integration | Probe against `aia-server.p12`: TLS 1.3, TLS 1.2 (`maxVersion`) through the error path, leaf+CA, refused port, a silent socket timing out (injected timeout), abort, no `process` warning for an IP. Fetcher: DER, PEM, 404, 2 redirects pass and 3 fail, redirect to `ftp:` or a credentialed URL, `content-length` and streamed overflow, timeout, untrusted https gives null, no auth or cookie headers. Inspector on fixtures: CA flags, `infoAccess`, `intermediate.isIssuerOf(leaf)`, the impostor (same name, wrong key) gives false, garbage gives null. Trust store round trip, restored in `finally` | Local servers on port 0 |
| E2E (`tests/e2e/server-trust/aia-chain-completion.test.ts`, the only file on 29391) | mTLS server with a leaf-only `aia-server.p12` and AIA served locally: TUI and CLI replays succeed (CLI stderr `''`); the AIA server was hit; the captured in-memory hand-off holds exactly the intermediate; a headless recording loads the page, the intermediate is in the list during the session and gone after stop. Control: with the root left out of the parent's list, the replay fails and the hand-off list is `[]` | Real composition, memory key store; decision 15 trust |

## Threat Matrix

| Boundary | Applicability | Design response | Planned RED tests |
|---|---|---|---|
| Documentation paths, Git selection, commit, push, PR commands | N/A: no VCS automation and no file classification | — | — |
| Shell and command resolution | N/A: no new child process or command | — | — |
| Child stdin protocol | Applicable | Strict array-of-strings check; a failure stops before any browser; later lines stay for `abort` | Missing field, non-array, non-string entry; hand-off plus `abort` in one chunk |
| Secrets | Applicable | The probe offers no client certificate; PEMs are public; argv and env unchanged | The probe server sees no client certificate; spawn snapshot |
| Outbound fetch to server-named URLs | Applicable | Decision 6 limits and the 5-URL cap (decision 4) | One fetcher test per limit; a sixth URL is never fetched |
| Trust widening | Applicable | Decisions 4 and 5; the system store is added on purpose (matches the browser; SECURITY.md) | Impostor, non-CA, expired, untrusted end, 4 hops |
| Process-wide CA list (recording) | Applicable | Restore exactly once | Stop, discard, close, failure |
| Silence / stderr | Applicable | No servername for IPs; no logs | `process` warning spy; CLI e2e stderr `''` |

## Migration / Rollout

- No data migration.
- The vault, `recording.json` and unassigned scripts are untouched. Assigned
  scripts are regenerated on every replay, so the parent and the prelude
  always match.
- On Node 22.13 to 22.18, startup now stops with the existing unsupported-Node
  message. That ships inside the unreleased 0.3.0, with no further version
  bump.
- Rollback: revert this change's commits before PR #22 merges. The hand-off is
  unreleased, so no compatibility is owed.

## Open Questions

- [ ] If port 29391 is busy on a CI runner, the e2e fails rather than skipping. This is accepted; the fixtures README explains how to regenerate with another port.
- [ ] The probe and the fetches connect directly. Behind a proxy-only network, completion silently adds nothing and the behavior is the same as today.
- [ ] Up to 10 s may be added before a certificate launch when origins cannot be reached. This is accepted as the bounded worst case. A CLI interrupt in that window is honored once the run starts, as for any interrupt during start today.
- [x] The archived vault design's open question about the server CA store is resolved for certificate launches: the OS store is trusted while a certificate is in use.
