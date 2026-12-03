# Tasks: Certificate vault

Single PR, commit groups per phase, no review budget. Every behavior task is
RED (failing test, seen failing for the right reason) -> GREEN (minimum code,
then a second case to triangulate) -> REFACTOR (tests green). Type-only
contract tasks are verified by `pnpm typecheck`. Tests never open browser
windows (`BROWSER_RECORDER_HEADLESS=1`), never touch the real keystore (only
`BROWSER_RECORDER_REAL_KEYSTORE_TESTS=1`) or real profiles, and write nothing
under `recordings/`. Limits: 40 lines per function, 300 per source file (800
per test), 3 parameters, complexity 10, depth 3. Do not weaken
`.dependency-cruiser.json`. Tests live in `tests/unit|integration|e2e/<feature>/`.
Marker `[P]` = may run in a parallel worktree after Phase 1 is merged;
unmarked tasks are sequential.

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | 9,000 - 12,000 (about 40% tests, fixtures and docs) |
| 400-line budget risk | High, but not applicable: AGENTS.md sets no review budget |
| Chained PRs recommended | No (single-pr, no budget; work packages are commit groups) |
| Suggested split | One PR, one commit group per phase |
| Delivery strategy | single-pr |
| Chain strategy | size-exception (not needed: AGENTS.md "No review budget") |

Decision needed before apply: No
Chained PRs recommended: No
Chain strategy: size-exception
400-line budget risk: High

### Suggested Work Units (commit groups inside the one PR)

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| P0-P1 | Spike, fixtures, shared contracts | PR 1 | `pnpm vitest run tests/unit/shared tests/integration/certificate-vault/leaf-route.test.ts` | Real `node` on fixtures | fixtures + `src/shared/domain` additions |
| P2-P4 | Vault domain, application, adapters | PR 1 | `pnpm vitest run tests/unit/certificate-vault tests/integration/certificate-vault` | Inspector child on fixtures | `src/certificate-vault/` |
| P5-P8 | Library, script, replay, capture | PR 1 | `pnpm vitest run tests/unit/script-library tests/unit/script-generation tests/unit/replay tests/unit/recording-capture` | Assigned script vs stub launcher | each feature folder |
| P9-P11 | Relaunch, TUI, wiring, mTLS e2e | PR 1 | `pnpm vitest run tests/unit/tui tests/unit/composition tests/e2e/certificate-vault` | `launchReplay` vs local `https.createServer` | `src/tui`, `src/composition` |
| P12-P14 | Docs, 0.3.0, reconcile, gate | PR 1 | `pnpm quality && pnpm test:coverage && pnpm build` | Full gate | docs + `package.json` |

## Phase 0: spike, fixtures, contract commit

- [x] 0.1 Spike (commit its findings into design Decision 6 + a comment): script `scratchpad` probe on `server.p12`/`client-modern.p12`: does `tls.createSecureContext` + `new tls.TLSSocket(...).getCertificate().raw` return the leaf without a handshake? Else use `secureContext.context.getCertificate()`. Record the choice (Open Question 1).
- [x] 0.2 Fixtures `tests/fixtures/certificates/{ca.pem,server.p12,client-modern.p12,client-legacy.p12,README.md}`: OpenSSL 3.x commands in README (modern defaults; `-legacy` for legacy; client subject `CN=BROWSER RECORDER TEST - 00000000T`; `-days 36500`; passwords `test-server|test-modern|test-legacy`); delete CA key, CSRs, serial; no PEM key committed. Spec: Legacy encryption accepted.
- [x] 0.3 `.gitattributes`: add `*.p12 binary` (R20). Test: `git check-attr binary` on a fixture.
- [x] 0.4 `.dependency-cruiser.json`/knip check: confirm fixtures and `inspector-source.ts` need no exceptions (no config edits).

## Phase 1: shared kernel and port contracts (own commit, main worktree)

- [x] 1.1 RED/GREEN `src/shared/domain/certificate-assignment.ts`: `CertificateAssignment`, `normalizeOrigin` (lowercase, default port dropped, path/query/fragment stripped, non-https -> failure), `parseOriginsText` (commas/whitespace, strips paths, 1-32, inline error kinds), `mergeOrigins` (user first, dedupe, cap 32). Tests `tests/unit/shared/certificate-assignment.test.ts`: `HTTPS://A.test:443/path?q=1#f`+`https://a.test` -> one; `http://`, `not a url`, 33 origins, empty; paths stripped example from tui spec; merge order and 30+5 cap.
- [x] 1.2 RED/GREEN `src/shared/domain/client-certificate.ts`: `ClientCertificateHandoff`, `OPENSSL_LEGACY_PROVIDER_FLAG` (type + constant; test pins the string).
- [x] 1.3 `src/shared/domain/recording.ts`: `readonly certificate?: CertificateAssignment`; typecheck only.
- [x] 1.4 `src/tui/application/ports/app-services.ts` and `src/tui/domain/app-views.ts`: add `certificates` port, `library.assignCertificate/suggestedOrigins`, `recording.start({browser, certificate})`, `LibraryEntryView.certificate` types (type-only; compile fixes in fake services under `tests/support/`).
- [x] 1.5 `src/recording-capture/application/ports/browser-launcher.ts`: `LaunchOptions.clientCertificate?` type; `src/replay/application` port for `ReplayLaunchDeps.certificates` shape (type-only).

## Phase 2: vault domain, pure (spec: certificate-vault) `[P]`

- [ ] 2.1 RED/GREEN `domain/vault-errors.ts`: closed kind sets (11 import kinds, use-time kinds, `debug-logging-enabled`), `VaultFailure`. Test: kind lists exact.
- [ ] 2.2 RED/GREEN `domain/vault-envelope.ts`: parse/serialize `{format,version:1,keyId,iv,tag,data}`, `aadFor(keyId)`, key-id check; unknown format/version, malformed JSON, key mismatch -> `vault-unreadable`.
- [ ] 2.3 RED/GREEN `domain/vault-contents.ts`: payload parse/serialize (`entries[]`); unique-fingerprint lookup.
- [ ] 2.4 RED/GREEN `domain/certificate-status.ts`: R12 table with injected clock: `validTo == now` expired; 2026-12-03 vs 2027-01-02 expiring-soon, 2027-01-03 valid; UTC calendar-day boundary near midnight.
- [ ] 2.5 RED/GREEN `domain/certificate-label.ts`: 1-60 printable, trim, case-insensitive unique; 60 ok / 61 fail, control char, collision `"fnmt"` vs `"FNMT"`.
- [ ] 2.6 RED/GREEN `domain/subject-fields.ts`: parse `GN/SN/CN/O` from subject string (multi-line, repeated keys).
- [ ] 2.7 RED/GREEN `domain/suggest-label.ts`: GN+SN; `NAME - 12345678Z`, `- NIF 12345678Z`, NIE never leak; O; `Certificate`; ` (2)`/` (3)` collision within 60 chars (the `ANA GARCIA LOPEZ (3)` scenario).
- [ ] 2.8 RED/GREEN `domain/typed-path.ts`: `normalizeTypedPath(text, home, platform)`: quotes, POSIX escapes, `~`, Windows backslashes kept, plain unchanged.
- [ ] 2.9 RED/GREEN `domain/inspection-result.ts`: parse inspector JSON; garbage, oversize, unknown kind -> typed failure. `domain/certificate-summary.ts`: summary without secrets.
- [ ] 2.10 RED/GREEN texts in `src/composition/certificate-messages.ts` (domain kinds -> text per design table, per-platform keystore text, label/path/folder interpolation): eleven import messages distinct; none contains a known password/key; only file-missing/file-denied contain the typed path; expired/expiring-soon wording. (Wiring comes in Phase 11.)

## Phase 3: vault application and ports (spec: certificate-vault) `[P]`

- [ ] 3.1 Ports `application/ports/{master-key-store,vault-file,vault-crypto,certificate-inspector,certificate-file-reader}.ts` (type-only) and in-memory fakes in `tests/support/memory-certificate-vault.ts` (key store, vault file, fake inspector) with their own support test.
- [ ] 3.2 RED/GREEN `application/vault-store.ts`: load/decrypt with cached key, write chain (one in-process chain), fresh IV per write; no vault -> `[]` without keystore; tampered -> `vault-unreadable` and file bytes identical; key gone -> `key-missing` untouched; last delete removes file.
- [ ] 3.3 RED/GREEN `application/pending-import.ts`: single slot `{token,pfxBase64,passphrase,inspection}`; emptied by commit, `discardImport`, new prepare; unknown token -> plain `Error`.
- [ ] 3.4 RED/GREEN `application/import-certificate.ts` step 1: `prepareImport` reads file (<= 1 MiB, `file-too-large` before inspector), inspects, duplicate check decrypts only if `vault.json` exists; all `file-*`/`wrong-password`/`not-a-certificate`/`unsupported`/`duplicate` leave no slot and never touch keystore on empty vault; returns token + suggested label + secret-free preview.
- [ ] 3.5 RED/GREEN step 2 `commitImport`: label rules -> `invalid-label` keeps slot; key created once (32 bytes) only when no vault and no key; reuse on second import; duplicate re-check; `keystore-unavailable` -> no vault file.
- [ ] 3.6 RED/GREEN `application/certificate-vault.ts`: `list` with status, `rename` (expired/assigned/unused ok; collision; unknown id `certificate-missing`), `remove` (unknown id), `unlockForUse` (missing/expired mapping at use layer, secrets only in return). REFACTOR files < 300 lines.

## Phase 4: vault adapters (spec: certificate-vault, threat matrix)

- [ ] 4.1 RED/GREEN `adapters/command-runner.ts`: integration with real `node`: stdin written then closed, timeout kill -> `timed-out`, ENOENT -> `missing`, 64 KiB cap, metacharacters literal, `shell:false`.
- [ ] 4.2 RED/GREEN `adapters/node-vault-crypto.ts`: AES-256-GCM seal/open with AAD, key id HMAC, fresh IV, tamper -> null; 32-byte `newKey`, UUID `newId`.
- [ ] 4.3 RED/GREEN `adapters/node-vault-file.ts` + `writePrivateFile`: folder 0700, temp `wx` 0600, fsync, rename with EPERM/EBUSY retry, temp removed on failure; mode assertions skipped on win32; read missing -> null.
- [ ] 4.4 RED/GREEN `adapters/node-certificate-file-reader.ts`: base64, `file-missing` (ENOENT), `file-denied` (EACCES, skip win32/root), >1 MiB.
- [ ] 4.5 RED/GREEN `adapters/inspector-source.ts` + `child-certificate-inspector.ts` (fixture integration): modern ok, legacy ok, wrong password, garbage -> `not-a-certificate`, legacy WITHOUT flag -> `unsupported`; leaf-route fixture test pins the Phase 0.1 choice; fake-runner unit: env lacks `NODE_OPTIONS`, `DEBUG`, `DEBUG_FILE`, argv has no secret, argv is `[--openssl-legacy-provider,-e,source]`.
- [ ] 4.6 RED/GREEN `adapters/macos-keychain-key-store.ts` (fake `CommandRunner`): `/usr/bin/security -i` with key only on stdin; non-base64 key refused (`^[A-Za-z0-9+/=]{44}$`); exit 44 -> null; read-back verify; reasons `locked|denied|timed-out|failed|verify-mismatch|tool-missing`; key absent from command/args/env.
- [ ] 4.7 RED/GREEN `adapters/windows-dpapi-key-store.ts` + `dpapi-scripts.ts` (`powershell.exe` from `SystemRoot`, `-EncodedCommand`, wrapped blob `master-key.dpapi`, fixed entropy, key on stdin) and `adapters/linux-secret-tool-key-store.ts` (`secret-tool store/lookup`, exit 1 empty -> null, `tool-missing`). Same assertions.
- [ ] 4.8 Opt-in `tests/integration/certificate-vault/real-keystore.test.ts` behind `BROWSER_RECORDER_REAL_KEYSTORE_TESTS=1`: unique account, round trip, cleanup; skipped by default (assert skip condition).
- [ ] 4.9 RED/GREEN `adapters/node-tls-load-check.ts`: `tls.createSecureContext` check; legacy pfx without flag -> failure mapped to `legacy-provider-unavailable`.

## Phase 5: script-library assignment (spec: script-library) `[P]`

- [x] 5.1 RED/GREEN `script-library/domain/parse-certificate-assignment.ts` + `parse-recording.ts`: strict read (id `^[A-Za-z0-9-]{1,64}$`, 1-32 normalized https origins); round trip; legacy file unchanged bytes; invalid entries reported invalid; no label/CN/fingerprint stored.
- [x] 5.2 RED/GREEN `domain/derive-certificate-origins.ts`: first-seen order, dedupe, ignore http/invalid (spec examples).
- [x] 5.3 RED/GREEN `recording-summary.ts`/`summarize-recording.ts`: expose certificate id for valid recordings; count test (3 for `c1`, invalid file not counted).
- [x] 5.4 RED/GREEN `application/library-service.ts` `assignCertificate(slug, a | null)`: normalizes + dedupes before writing; non-https/empty/33 fail with no write; null unassigns and regenerates `script.mjs`; unknown slug; serialized with rename (concurrent test); rename and `changeBrowser` keep the assignment. Keep file < 300 lines (split helper if needed).

## Phase 6: script generation (spec: script-generation) `[P]`

- [x] 6.1 RED golden: unassigned `generateScript` output byte-identical to a committed pre-feature golden; no `node:tls`.
- [x] 6.2 RED/GREEN `script-generation/domain/certificate-prelude.ts`: first-line hand-off read (`readable`+`unshift`, 10 s, 2 MiB), `::error - "..."` + exit 1 on missing line, early end, timeout, malformed (message has no payload), no env channel; `tls.createSecureContext` pre-check text; `withClientCertificates` one entry per origin. Keep `script-prelude.ts` (near cap) untouched except an export if needed.
- [x] 6.3 RED/GREEN `generate-script.ts`: emit `node:tls` import, comment, prelude and `openContext(withClientCertificates(...))` only when assigned; text contains no id/label/CN/fingerprint/origins/password.
- [x] 6.4 Integration `tests/integration/script-generation/certificate-script.test.ts` with real `node` and stub launcher: hand-off applied per origin; hand-off + `abort` in one chunk aborts; missing/timeout/malformed emit `::error` and no launch; env value ignored; unassigned `abort` unchanged. (Run the script with the legacy flag; no browser.)

## Phase 7: replay and CLI (spec: replay, cli)

- [x] 7.1 RED/GREEN `replay/domain/certificate-handoff.ts`: hand-off line `{"version":1,"certificate":{...}}\n`.
- [x] 7.2 RED/GREEN `replay/application/replay-runner.ts` + `adapters/script-checking-spawner.ts`: assigned -> argv `[flag, scriptPath]`, env `DEBUG=''`,`DEBUG_FILE=''` keeping `NODE_OPTIONS`, first stdin write is hand-off, `abort` after it; unassigned spawn argv/env equal today's; `withScriptCheck` checks last argument; no secret in argv/env.
- [ ] 7.3 RED/GREEN `composition/client-certificate-launch.ts` + `launch-replay.ts` (`ReplayLaunchDeps.certificates`): regenerate -> `unlockForUse` -> plan -> spawn; failures `certificate-missing|expired|vault-unreadable|key-missing|keystore-unavailable|legacy-provider-unavailable` spawn nothing (spy `ProcessSpawner`); expiring-soon proceeds; recovery after reassign; server-rejection `::error 2` -> failed step, `recording.json` unchanged.
- [ ] 7.4 RED/GREEN `composition/create-replay-command-services.ts` + CLI formatting: failure -> one stderr line (label, recovery action), empty stdout, exit 1; expiring-soon -> exactly one stderr warning with label and days left; valid -> usual output; exactly one replay child, no relaunch; `certificate list` exits 2 with usage; no password/cert bytes in stdout/stderr.

## Phase 8: recording capture (spec: recording-capture)

- [ ] 8.1 RED/GREEN `recording-capture/adapters/patchright-browser-launcher.ts` + `ports/browser-launcher.ts`: `clientCertificate?` -> `clientCertificates` entries per origin only; none given -> options equal today's; several origins.
- [ ] 8.2 RED/GREEN `composition/recording-certificate.ts`: debug guard (`DEBUG` non-empty in-process -> `debug-logging-enabled`, launcher never called; empty proceeds), unlock, in-process load check, expired/missing/vault/key/keystore/legacy failures abort before launch; expiring-soon starts.
- [ ] 8.3 RED/GREEN sink wrapper in `recording-certificate.ts`: `save` adds `{certificate:{id, mergeOrigins(chosen, derive(rec))}}`; none -> no field; scan written files for password/pfx. `recording-session.ts` only if needed.

## Phase 9: TUI relaunch (spec: tui Legacy provider relaunch) `[P]`

- [x] 9.1 RED/GREEN `composition/legacy-provider-relaunch.ts` (pure): skip on flag in `execArgv`/`NODE_OPTIONS` or guard `BROWSER_RECORDER_LEGACY_PROVIDER=1`; child env has guard and no `DEBUG`/`DEBUG_FILE`; exit mapping (code propagated, signal n -> 128+n POSIX, 1 win32).
- [x] 9.2 RED/GREEN `composition/relaunch-tui.ts` (fake spawner/process): one child with inherited stdio; SIGINT/SIGBREAK ignored, SIGTERM/SIGHUP forwarded; exit 3 propagated; spawn error -> in-process and remembered notice (shown only on `legacy-provider-unavailable`).
- [x] 9.3 `src/main.ts` + `composition/run-tui-app.ts`: dispatch only; CLI mode never relaunches (test with spy spawner for `replay demo`).

## Phase 10: TUI (spec: tui)

- [ ] 10.1 Refactor (tests stay green) to make room: move `Handlers` to `tui/application/intent-handlers.ts`, per-screen submit/cancel/confirm/report to `screen-router.ts`, reducer `Handlers` type to `tui/domain/reducer-handlers.ts`. `tui-controller.ts` is at 307 raw lines: must end <= 300.
- [ ] 10.2 RED/GREEN `render/field-view.ts` + `domain/reduce-form.ts`: `FieldSpec.isMasked` renders one `•` per char; `hunter2` never in a frame.
- [ ] 10.3 RED/GREEN `main-menu-items.ts`, `app-state.ts`, `app-action.ts`, `intent.ts`, `keymap.ts`, `keymap-certificates.ts`, `reduce-certificates.ts`, `app-reducer.ts`: Certificates screen, modes (list, import source/label, rename, delete confirm default "no"), Esc to menu; password emptied on step 1 submit (before await), cancel, screen change; step 2 state has no password.
- [ ] 10.4 RED/GREEN `application/certificates-flow.ts` + `certificate-intents.ts`: step 1 failure inline and clears password; duplicate names the label, no step 2; success -> step 2 with prefilled editable label; `invalid-label` stays on step 2 with the token kept; keystore/key/vault failures inline; Esc at either step calls `discardImport(token)`; leaving mode discards; success returns to list with new entry selected; rename any status with label errors inline; delete prompt shows usage count via `countAssigned`, declined keeps.
- [ ] 10.5 RED/GREEN `render/screens/certificates-screen.ts`, `certificate-import-form.ts`, `certificate-status-label.ts`, `render-app.ts`: rows label/CN/expiry/status (valid, 10 days, expired); empty state text; hints <= 80 columns; no NIF/DNI in rendered text; no password in frames.
- [ ] 10.6 RED/GREEN `domain/certificate-picker.ts` + `application/certificate-assign-flow.ts` + `library-flow.ts` + keymap `c`: rows "No certificate" first, statuses, origins field prefilled from stored or `suggestedOrigins`; assign, edit, unassign; invalid/empty/33 origins and expired inline errors with nothing saved; stale assignment preselects "No certificate" with notice; `c` no-op on an empty library; Esc no change.
- [ ] 10.7 RED/GREEN `render/screens/library-certificate-assign.ts`, `certificate-picker-lines.ts`, `library-screen.ts`: picker and origins rendering, `c` hint, row marker (label + status, warning for missing/expired, "certificate status unknown").
- [ ] 10.8 RED/GREEN `tui/application/recording-flow.ts`, `domain/reduce-form.ts`, `render/screens/new-recording-screen.ts`: certificate picker after browser/profile (default none), origins prefilled with start-URL https origin (empty if blank/non-https), expired refused on confirm, empty origins error, start passes `certificate`. Existing new-recording tests untouched.
- [ ] 10.9 RED/GREEN TUI certificate failure display: replay/recording failure kinds shown as a visible secret-free message and the library stays usable (expired-on-replay scenario).

## Phase 11: composition wiring and end-to-end

- [ ] 11.1 RED/GREEN `composition/certificate-vault-wiring.ts`: keystore per platform (mac/win/linux) with `CommandRunner`; `ProductionOptions.keyStore?` test override in `create-production-services.ts`.
- [ ] 11.2 RED/GREEN `composition/certificate-app-services.ts`: TUI `certificates` port, `assignCertificate` wiring (vault-validated, expired refused), `suggestedOrigins`, `countAssigned` from valid summaries; library join: ONE `vault.list()` per load, skipped when no row is assigned, failure -> "unknown" cached 30 s (2 s refresh does not respawn helpers; injected clock). Wire into `create-app-services.ts` (near cap: move code out, do not grow).
- [ ] 11.3 E2E `tests/e2e/certificate-vault/mtls-replay.test.ts` (headless, memory key store, `https.createServer({requestCert,rejectUnauthorized,ca})`, wrapping spawner adds `NODE_EXTRA_CA_CERTS`): modern and legacy p12 replay via `launchReplay` and `runReplayCommand`; fails without a certificate; process counts (R7); scan argv, env, `recording.json`, `script.mjs`, `vault.json` for passphrase, pfx base64, CN.

## Phase 12: docs and version

- [ ] 12.1 `README.md`: Certificates menu, import steps, library `c`, new-recording picker, storage location, relaunch, CLI errors, standalone assigned scripts wait for stdin; `SECURITY.md`: key custody, stdin-only, DEBUG refusal, browser TLS-error behavior for unlisted origins, `NODE_OPTIONS` risk, `NODE_EXTRA_CA_CERTS`, out of scope (OS stores).
- [ ] 12.2 `AGENTS.md`: add `certificate-vault` to the feature list and `BROWSER_RECORDER_REAL_KEYSTORE_TESTS=1` (touches the real OS keystore, never set in CI).
- [ ] 12.3 `package.json` 0.2.0 -> 0.3.0 per `scripts/release-impact-policy.ts` (run its test; no tags or releases).

## Phase 13: reconciliation

- [ ] 13.1 Fix spec text (design wins): `specs/certificate-vault/spec.md` and `specs/tui/spec.md` say `key-missing`/`vault-unreadable` appear in step 2 only, but the design's step 1 duplicate check decrypts an existing vault, so they, and `keystore-unavailable`, can also surface in step 1. Also align the "Step 1 returns" list with the design's preview. Record any other mismatch found in apply-progress.

## Phase 14: final quality gate

- [ ] 14.1 `pnpm format`, then `pnpm quality` (typecheck, lint:strict, format:check, deadcode, deps:check, test); fix without weakening rules.
- [ ] 14.2 `pnpm test:coverage` and `pnpm build`; confirm `dist/` contains the inspector source, no browser window opened, no hook bypassed.

## Requirement traceability

| Spec requirement | Tasks |
|---|---|
| certificate-vault: Import, Label, Suggested label, Path, Typed failures, Duplicate | 2.5-2.10, 3.3-3.5, 4.4-4.5 |
| certificate-vault: Key custody, Encrypted storage, Secrets boundary | 2.2, 3.2, 4.2-4.3, 4.6-4.8, 11.3 |
| certificate-vault: List status, Rename, Delete, Out of scope | 2.4, 3.2, 3.6 |
| script-library: all | 5.1-5.4, 1.1 |
| script-generation: all | 6.1-6.4 |
| replay, cli: all | 7.1-7.4, 11.3 |
| recording-capture: all | 8.1-8.3, 4.9 |
| tui: menu, import, rename/delete, `c`, library, new form, relaunch, messages | 9.1-9.3, 10.1-10.9, 11.1-11.2 |
