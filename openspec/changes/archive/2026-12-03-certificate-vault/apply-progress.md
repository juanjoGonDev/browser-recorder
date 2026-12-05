# Apply progress: certificate-vault

All 14 phases are done and every task in `tasks.md` is ticked. Work ran as
Batch A (Phases 0-1, main worktree), six parallel packages merged into
`feat/certificate-vault`, and a final batch (Phases 11-14, main worktree).

## Packages and commits

| Package   | Tasks                                 | Commits                                                                                                                                                                                                  |
| --------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Batch A   | 0.1-0.4, 1.1-1.5                      | `a09d261` fixtures and leaf-certificate route, `f004c06` shared kernel contracts                                                                                                                         |
| store     | 2.1-2.10, 3.1-3.6, 4.1-4.9            | `187e483` domain and messages, `df70bba` crypto, ports and fakes, `26629a3` vault store and use cases, `9488fbe` runner, private file, file reader, `52200d4` inspector and TLS check, `cb8d807` key stores |
| library   | 5.1-5.4, 9.1-9.3                      | `afd70f5`, `4ca3d98`, `5d52b50`, `f3fce3d`, `a35fe50`, `5f9292c`                                                                                                                                         |
| script    | 6.1-6.4, 7.1, 7.2                     | `be1dcf1` assigned script generation, `0212692` stdin hand-off                                                                                                                                           |
| tui       | 10.1-10.9                             | `239f983`, `9ef3e12`, `8cffbc2`, `b929841`, `571a867`, `7f9ff97`                                                                                                                                         |
| recording | 8.1-8.3                               | `8c4e4bd` launcher `clientCertificates`, `9315420` prepare and sink wrapper                                                                                                                              |
| replay    | 7.3, 7.4                              | `b5706b8` unlock before launch, `1021220` CLI services and integration                                                                                                                                   |
| final     | 11.1-11.3, 12.1-12.3, 13.1, 14.1-14.2 | `def44ed` key store per platform, `fd111be` recording session forwards the certificate, `ca99bc3` composition wiring, `f6a0b57` e2e mTLS replay, `3e1e33a` docs, `638ddb7` version 0.3.0, then the reconciliation commit |

## Spike outcome (0.1, Open Question 1)

Probed on Node 22.23.1 with OpenSSL 3.6.2 fixtures. The documented route
`tls.createSecureContext` + `new tls.TLSSocket(new net.Socket(), { isServer: true, secureContext }).getCertificate().raw`
returns the client leaf (not the CA) with no handshake, for the modern p12 and,
with `--openssl-legacy-provider`, for the legacy p12. `X509Certificate` exposes
`validFromDate`, `validToDate` and `fingerprint256`. The legacy p12 without the
flag fails with `ERR_CRYPTO_UNSUPPORTED_OPERATION` ("Unsupported PKCS12 PFX
data"), which the inspector maps to `unsupported`. Decision: the documented
route; the `context.getCertificate()` fallback is not needed. Recorded in
design Decision 6 and Open Questions; pinned by
`tests/integration/certificate-vault/leaf-route.test.ts`.

## Deviations from the design and how the docs were reconciled

| #   | Deviation                                                                                                                                                                                                  | Resolution                                                           |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 1   | Step 1 import can also fail with `key-missing`, `vault-unreadable` and `keystore-unavailable`: the duplicate check decrypts an existing vault.                                                             | Specs `certificate-vault` and `tui`, design Decision 13 fixed (13.1) |
| 2   | Step 1 returns an opaque token, the suggested label and a secret-free preview (CN, expiry, status, days left), not the fingerprint or the name parts.                                                      | Spec `certificate-vault` aligned with design Decision 14             |
| 3   | `recording.start` takes `certificate?: CertificateAssignment \| null` (optional) so existing callers and tests keep compiling; absent and `null` both mean none.                                           | Design contract fixed                                                |
| 4   | `ClientCertificateSource.handoffFor` returns `{ handoff, warnings } \| null` so the expiring-soon warning rides `LaunchedReplay.warnings`.                                                                 | Design contract added                                                |
| 5   | TUI import modes are `import-source` and `import-label`; the Certificates menu entry sits between Library and Quit.                                                                                        | Spec `tui` fixed                                                     |
| 6   | Inspector output that is garbage, unknown or timed out maps to `not-a-certificate` (the closed set is kept).                                                                                               | Spec and design fixed                                                |
| 7   | `discardImport` with an unknown or stale token is a no-op; `commitImport` with one is a plain `Error`.                                                                                                     | Design Decision 14 fixed                                             |
| 8   | `RecordingSummary` gained `certificateOrigins`: the library join and the `c` picker need the origins, which are not secret. The Phase 5 assertion "no origins in the summary" was changed to pin the new contract. | Design contract noted                                                |
| 9   | Two composition modules were added to stay under 300 lines: `recording-launch.ts` (recording start, certificate refusal before any draft) and `library-certificate-join.ts` (one `vault.list()` per load, failure remembered 30 s). `create-app-services.ts` went from 242 to 208 lines. | Design File Changes noted                                            |
| 10  | `AppServicesDeps` carries `certificates: CertificateWiring` (vault, load check, platform, vault folder, DEBUG environment) and `relaunchNotice`, both required; tests build them through `certificateDeps` in `tests/support/app-services-rig.ts`. | None needed                                                          |
| 11  | `ReplayLaunchDeps.certificates` stays optional (absent means an unassigned replay); production always passes it.                                                                                           | None needed                                                          |
| 12  | The TUI services map a typed `VaultFailure` to a secret-free `Error`; recording and replay refusals use `CertificateUseError` (`.failure`).                                                                | None needed                                                          |
| 13  | `LEGACY_PROVIDER_UNAVAILABLE` in `relaunch-tui.ts` is typed as the vault's failure kind instead of a bare string.                                                                                          | Done in 11.2                                                         |
| 14  | `depcruise` forbids type cycles, so `CertificatePicker` lives in `tui/domain/app-state.ts` (re-exported from `certificate-picker.ts`).                                                                     | None needed                                                          |
| 15  | The e2e test (11.3) stands in only the parent TLS pre-check for the legacy p12: the vitest worker has no OpenSSL legacy provider. The replay child that really opens the certificate runs with `--openssl-legacy-provider`. | Documented in the test                                               |
| 16  | The Windows and Linux key store exit statuses are verified only by the opt-in real keystore tests (design Open Question, still open).                                                                      | Stays an Open Question                                               |

No edit was needed in `knip.json` or the dependency-cruiser rules (0.4).

## Package notes

- **store**: `createCertificateVault({file, keys, crypto, inspector, reader, now, home, platform})`;
  `VaultFailure` carries `.failure`; `createNodeTextFile(path)` serves the
  Windows `master-key.dpapi` blob; key stores accept an optional `account`
  (used only by the opt-in test). `unlockForUse` returns expired entries (the use
  layer maps expiry). `preview.commonName` may hold the NIF: the TUI never
  renders it raw.
- **library**: `countCertificateUses` lives in `script-library/application`
  (domain cannot import ports); `assignCertificate` normalizes and returns the
  Recording; `runTuiApp` takes `relaunch?` and `createServices({notice})`.
- **script**: an assigned script exports `readClientCertificates` and
  `withClientCertificates`; the replay args are `[flag, script]` and the env has
  `DEBUG` and `DEBUG_FILE` empty; the script-checking spawner checks the last
  argument.
- **tui**: wrapped errors indented by N need `indentedErrorLines`.
- **recording**: `prepareRecordingCertificate` checks `DEBUG` before it unlocks
  anything; the sink wrapper merges chosen and derived origins.
- **replay**: unlock runs before `planReplay`, so a refusal copies no profile;
  the importing vault instance caches its key (tests use `rig.build()` for a
  fresh one).

## Strict TDD notes (final batch)

| Task | RED seen                                                                                                                                                                              | GREEN and triangulation                                                                                           |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 11.1 | `ERR_MODULE_NOT_FOUND`; the win32 case then failed because no blob exists in a missing folder (test fixed with a real blob in scratch)                                                | darwin, linux, other platform, win32, injected key store, vault folder                                            |
| 11.2 | `createCertificateServices is not a function`; recording session: the launcher saw no `clientCertificate`; rig: `unavailableCertificateServices is not a function`; summary lacked origins | 15 service tests; 10 integration tests (launch, sink, DEBUG, expired, missing, expiring soon, join, unknown row, replay stdin, fail-fast); production wiring over a memory key store |
| 11.3 | Not a behavior change (existing code under a real browser). Non-vacuity proven by mutation: listing another origin made the three certificate replays fail                          | modern and legacy through the TUI path and the command, no certificate, one child per replay, secret scan        |

Every test is headless and uses the memory key store.

## Final gate (Phase 14)

All run on Node 22 in the feature worktree, with the lefthook hooks active (no
`--no-verify`).

| Gate                                                                                  | Result                                                                                       |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `pnpm format`                                                                         | Clean                                                                                        |
| `pnpm quality` (typecheck, lint:strict, format:check, deadcode, deps:check, test)     | Exit 0; deps: no violations (312 src modules, 629 test modules); 270 test files passed, 3042 tests passed, 7 skipped |
| `pnpm test:coverage`                                                                  | Exit 0; 271 files passed, 3052 tests passed, 7 skipped; all files 98.04% statements, 94.55% branches, 98.08% functions, 98.89% lines |
| `src/certificate-vault/` coverage                                                     | 98.11% statements (572/583), 99.22% lines (509/513), 94.53% branches (242/256), 97.96% functions (144/147) |
| `pnpm build`                                                                          | Exit 0; `dist/certificate-vault/adapters/inspector-source.js` holds the inspector source     |

The first coverage run failed one per-file threshold: `src/tui/application/screen-router.ts`
(78.12% statements) after the Phase 10 refactor had moved its `report` branches
out of the controller. `tests/unit/tui/screen-router.test.ts` now covers every
branch of it (commit `test(tui): cover every screen router branch`).

No test opened a browser window (the e2e is headless) and none touched the real
keystore or a real browser profile.

## Verify remediation

Fixes after the failed verify, one commit each. RED evidence is the failing assertion seen before the production change.

| Finding | Test | RED evidence | Commit |
| --- | --- | --- | --- |
| 1 CRITICAL: the CLI ran the in-process load check, so every legacy p12 was refused | `tests/integration/composition/production-replay-legacy-certificate.test.ts` (real production source, `client-legacy.p12`, fake spawner) and the e2e without the `loadCheck` stubs | Replay exited 1 with `The certificate "Legacy FNMT" uses legacy encryption ...` and no child spawned | `cad2ac0` fix: let the replay child load legacy certificates instead of checking them in-process |
| 2 WARNING: slot clear not pinned (M22) | `import-certificate.test.ts > stores the label ... then empties the slot` now asserts the plain `Unknown pending import token.` error, not a `VaultFailure` | With `deps.slot.clear()` removed the test fails (`expected true to be false`, was the `duplicate` failure); restored | `5c316cd` test: pin that a committed import empties the pending slot |
| 3 WARNING: rename leaves recordings untouched | `tests/integration/composition/certificate-rename-recordings.test.ts` (valid and expired, byte-identical recordings and scripts, replay still hands the certificate over) | Characterization test; a mutation that makes rename touch a recording fails all 3 tests; restored | `8812d58` test: prove renaming a certificate leaves assigned recordings untouched |
| 4 SUGGESTION: GCM tag and IV length | `node-vault-crypto.test.ts > rejects a truncated tag and a wrong-length IV` | `expected 'top secret' to be null` (a 4-byte tag opened) | `7e6d544` fix: reject a vault with a truncated tag or a wrong-length IV |
| 5 SUGGESTION: relaunch decided on the child `spawn` event | `relaunch-tui.test.ts > never runs a second TUI when the child errors after it started` | `expected { kind: 'spawn-failed' } to deeply equal { kind: 'exited', exitCode: 7 }` | `867964b` fix: decide the TUI relaunch on the child spawn event |
| 6 SUGGESTION: `vault.json` plaintext | `vault-store.test.ts > keeps the fingerprint, common name, label, passphrase and pfx out of the file bytes` | Characterization test (the property already held) | `a51b8e3` test: keep every vault secret out of the vault.json bytes |
| 7 housekeeping | `pnpm install`; `git diff pnpm-lock.yaml` is empty | n/a | n/a |

Design reconciliation (decisions 9 and 19, specs `replay` and `cli`): neither replay path loads the file in-process. The replay child's own `tls.createSecureContext` pre-check reports the legacy-provider-unavailable text and exits 1. The in-process load check stays only for recording. `createClientCertificateSource` lost its `loadCheck` and `noticeFor` dependencies; `ProductionOptions.spawner` is a test seam.

Gate after remediation: `pnpm quality` exit 0 (273 test files passed, 3059 tests passed, 7 skipped); `pnpm test:coverage` exit 0 (273 files, 3059 tests, 7 skipped; all files 98.05% statements, 94.55% branches, 98.08% functions, 98.89% lines); `pnpm build` exit 0.
