# Apply progress: Client certificate chain completion

Mode: Strict TDD, hybrid store, single PR (commits on PR #22), no version bump
(0.3.0). All 12 phases are done; `tasks.md` is fully ticked.

## Commit groups

| Unit | Commit |
|---|---|
| Part A (request-notice verify fixes) | `test: make certificate request detection deterministic` |
| Planning | `docs: propose server chain completion through AIA` |
| P0 | `refactor: add the extra CA certificates hand-off field` |
| P1 | `feat: add the server trust domain rules` |
| P2 | `feat: complete server chains through AIA issuers` |
| P3 | `test: add the AIA certificate fixtures` |
| P4 | `feat: add Node adapters for chain probing and issuer fetching` |
| P5 | `feat: trust completed server chains in generated scripts` |
| P6 | `feat: complete server chains before a certificate replay` |
| P7 | `feat: trust completed chains during a certificate recording` |
| P8 | `chore: require Node 22.19.0 for the CA list API` |
| P9 | `docs: describe server chain completion and the Node minimum` |
| P10 | `test: cover chain completion against an mTLS server` |
| fixes | `test: give the integration hand-off its extra CA list`, `test: cover the remaining chain completion scenarios` |
| P11 | `docs: reconcile chain completion specs with the design` |

## TDD cycle evidence

RED is a test file that fails because the module or behavior does not exist
(missing module, or the assertion failing for the stated reason), seen before the
code. Triangulation is a second case with different data.

| Task | Test file | Layer | Safety net | RED seen | GREEN | Triangulation | Refactor |
|---|---|---|---|---|---|---|---|
| 0.1-0.3 | `tests/unit/replay/certificate-handoff.test.ts`, `tests/unit/shared/client-certificate.test.ts` | Unit | 2657 unit tests green before | 2 failing (serialization) | 3/3, then 220 unit files green | `["PEM-A","PEM-B"]` and `[]` | typecheck-driven literal updates in 13 files |
| 1.1 | (constants) | Unit | N/A (new) | typecheck/imports in 1.6 | via 1.6 | skipped: constants only | none |
| 1.2 | `ca-issuers.test.ts` | Unit | N/A (new) | module missing | 8/8 | 8 cases incl. JSON-quoted, 7 URLs, unfetchable not taking a slot | extracted `unquote`, `uriOf` |
| 1.3 | `issuer-url.test.ts` | Unit | N/A (new) | module missing | 14/14 | accept and reject tables, relative redirect | none |
| 1.4 | `probe-target.test.ts` | Unit | N/A (new) | module missing | 7/7 | DNS, IPv4, IPv6, garbage | none |
| 1.5 | `certificate-facts.test.ts` | Unit | N/A (new) | module missing | 3/3 | both boundaries inclusive, 1 ms outside | none |
| 1.6 | `extra-certificates.test.ts` | Unit | N/A (new) | module missing | 6/6 | overflow dropped whole, later smaller kept, exact fill | none |
| 2.2 | `walk-issuer-chain.test.ts` | Unit | N/A (new) | module missing | 15/15 | 1 hop, 2 hops, 4 hops, loop, self-issued, non-CA vs non-issuing | split into `fetchIssuer` |
| 2.3 | `complete-server-chains.test.ts` | Unit (fake timers) | N/A (new) | module missing | 11/11 | empty probe, dedupe, deadline, budget | params reduced with `OriginContext` |
| 2.4 | `trust-extra-certificates.test.ts` | Unit | N/A (new) | module missing | 6/6 | each failure leaves the list alone | none |
| 3.1-3.3 | `tests/unit/repository/certificate-fixtures.test.ts` | Unit | N/A (new) | 4 failing | 4/4 | files, README, `.gitattributes`, leaf-only note | none |
| 4.1 | `node-x509-certificate-inspector.test.ts` | Integration | N/A (new) | module missing | 8/8 | impostor, reversed direction, DER/PEM, PKCS#7 | none |
| 4.2-4.3 | `node-tls-chain-probe.test.ts` | Integration | N/A (new) | module missing | 11/11 | TLS 1.3, TLS 1.2 error path, refused, silent, abort, IP warning | split `probeSocket`, `connect` (40-line cap) |
| 4.4 | `node-http-issuer-fetcher.test.ts` | Integration | N/A (new) | module missing | 15/15 | one case per limit | none |
| 4.5 | `node-tls-trust-store.test.ts` | Integration | N/A (new) | module missing | 4/4 | set, restore | none |
| 5.1-5.3 | `tests/unit/script-generation/certificate-prelude.test.ts` | Unit (child node) | 20/20 existing | 6 failing | 26/26 then 360 green | extras, empty, system-only, throwing set, no API, bad PEM | none |
| 6.1-6.3 | `client-certificate-launch.test.ts`, `server-trust-wiring.test.ts` | Unit | 14/14 existing | 3 + missing module | 19/19 | result, empty, rejecting, unassigned, expired | `completeQuietly` shared helper |
| 6.4-6.5 | `certificate-services.test.ts`, `production-replay-server-trust.test.ts` | Integration | 14 existing | wiring mutated away: 1 failing | 14/14, 6/6 | TUI and CLI, rejecting, no certificate | none |
| 7.1 | `recording-certificate.test.ts` | Unit | 22 existing | 2 failing | 30/30 | refusals never complete | none |
| 7.2-7.3 | `recording-launch-server-trust.test.ts` | Unit (rig) | existing composition tests | 6 failing | 9/9 | stop, discard, close, launch failure, failure before trust | `trustForLaunch`, `releaser` |
| 8.1-8.4 | `assert-supported-node`, `run-cli-app`, `run-tui-app`, `dispatch-entry`, `workflows`, `community-files` | Unit | 390 existing | 11 failing | 390/390 | 22.18 refused, 22.19 accepted, publish job unchanged | none |
| 9.1 | `community-files.test.ts` | Unit | existing | 4 failing | 343/343 repository tests | SECURITY, README, AGENTS | none |
| 10.1-10.4 | `tests/e2e/server-trust/aia-chain-completion.test.ts` | E2E headless | existing e2e green | first run: controls passed instead of failing (see Deviations) | 5/5, 3 runs | control, root nowhere | none |

Test summary: about 330 tests added across 30 files (unit, integration and
5 e2e). Pure functions created: 9 (`caIssuersUrls`, `isFetchableIssuerUrl`,
`redirectTarget`, `probeTarget`, `isUsableIssuer`, `collectExtraCertificates`,
`trustedUnion`, `readChain` helpers, `walkIssuerChain` is async but IO-free).

## Gate (P12)

| Command | Result |
|---|---|
| `pnpm quality` | exit 0: 305 files passed, 2 skipped; 3379 tests passed, 7 skipped; knip and both depcruise runs clean |
| `pnpm test:coverage` | exit 0: statements 98.14, branches 94.82, functions 98.15, lines 98.94 |
| `pnpm build` | exit 0 |
| New e2e, 3 runs | 5/5 each |
| Part A flake check | 8 runs of unit + integration recording-capture: 8/8 |

## Deviations and reconciliations

1. Specs and design won over the task text: the CA list is `default + system + extra` even when `extra` is empty (tasks 2.4 and 7.2 said "no call"); fixed in tasks.md.
2. A deferred read in the TLS 1.2 probe cannot be detected on Node 22.23.1 (the handle is still readable a tick later), so the "fails if the read is moved behind await" test cannot exist; the synchronous read is kept as the contract.
3. Patchright answers a failed chain check with HTTP 503, so a replay with an incomplete chain still ends as succeeded. The e2e controls assert that the server accepted no client certificate; the replay spec scenario was reworded accordingly.
4. `ProductionOptions.serverTrust` and `createServerTrust(adapters?)` were added as test seams (decision 15 still rejects a `trustStore` seam).
5. Tests named in tasks.md under `tests/unit/composition/create-app-services.test.ts` and `recording-launch.test.ts` live in `tests/integration/composition/certificate-services.test.ts` and `tests/unit/composition/recording-launch-server-trust.test.ts`.
6. Task 5.4 does not apply: the recording runs in-process (covered by 7.2 and 7.4).
7. The planning docs mentioned the owner's banned words as examples; they were scrubbed from the two committed files (unpushed history rewritten with filter-branch before any further commit).
8. P0's full-suite claim covered unit tests only; the integration hand-off builder in `certificate-script.test.ts` was fixed in a follow-up commit once the gate found it.
