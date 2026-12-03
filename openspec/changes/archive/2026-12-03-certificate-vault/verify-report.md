```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:67c2980f6c8a023007096608ecce694c0d22f1a4a216d604455c9709cd28df4b
verdict: pass
blockers: 0
critical_findings: 0
requirements: 39/39
scenarios: 164/164
test_command: pnpm quality && pnpm test:coverage
test_exit_code: 0
test_output_hash: sha256:67c2980f6c8a023007096608ecce694c0d22f1a4a216d604455c9709cd28df4b
build_command: pnpm build
build_exit_code: 0
build_output_hash: sha256:de1b559b9760be4b2861c5659fb113ea6e1040ab6559030f2b5367aad6eac4b9
```

## Verification Report

**Change**: certificate-vault
**Version**: N/A
**Mode**: Strict TDD
**Round**: 2, re-verification after remediation. Round 1 failed at d01befe with 1 CRITICAL.
**Branch**: feat/certificate-vault at 83f3f5a: 41 feature commits plus 7 worktree merges over ab2dc26, and `origin/main` merged in.
**Persistence**: validator unavailable (gentle-ai 3.7.0: `sdd-verify-validate` is an unknown command); persisted because the orchestrator explicitly asked for hybrid persistence.

### What changed since round 1
| Commit | Content | Checked |
|---|---|---|
| 914633d | `Merge commit 'f437a53'`. The tree is identical to d01befe (`git diff d01befe 914633d` is empty), and f437a53's tree equals ab2dc26's | No src change |
| 20456ed | Merges `origin/main`. Its diff equals exactly the 2d1d8cb diff (`.github/workflows/release.yml`, `tests/unit/repository/workflows.test.ts`); `origin/main` is now an ancestor of HEAD | No src change |
| cad2ac0 | CRITICAL 1 fix: the replay `ClientCertificateSource` loses `loadCheck` and `noticeFor`; neither replay path loads the pfx in-process; `ProductionOptions.spawner` test seam; e2e and CLI stubs removed; new `production-replay-legacy-certificate.test.ts`; replay/cli specs and design 9/19 amended | Fixed (see below) |
| 5c316cd | Round-1 WARNING 1: the slot-clear test now asserts the plain `Unknown pending import token.` error | Fixed (M22 now caught) |
| 7e6d544 | GCM `authTagLength: 16` and IV/tag length checks | Fixed |
| 867964b | Relaunch decided on the child `spawn` event | Fixed |
| 8812d58 | Rename leaves assigned recordings byte-identical (valid and expired) | Fixed |
| a51b8e3 | `vault.json` bytes free of fingerprint, CN, label, passphrase and pfx | Fixed |
| 83f3f5a | `apply-progress.md` remediation table with RED evidence | Present |

### CRITICAL 1: reproduced against the new code
I re-ran the round-1 scratch check outside the repo through the production wiring: `createProductionServices` with a memory key store, the legacy fixture imported and assigned, then `createProductionReplayCommandServices(...).startReplay('legacy')` with a capturing spawner. The running process had no `--openssl-legacy-provider` (its execArgv was `--experimental-strip-types --no-warnings`).

```text
1. legacy import status: valid
2. CLI spawned replay child: args = ["--openssl-legacy-provider","script.mjs"]
   env DEBUG/DEBUG_FILE = ["",""]
   passphrase/pfx in argv or env: false
3. hand-off loaded by a child WITH the flag: loaded | WITHOUT the flag: failed ERR_CRYPTO_UNSUPPORTED_OPERATION
4. CLI replay status: succeeded
```

Round 1 got `CertificateUseError ... cannot load the OpenSSL legacy provider` at this point, with no child spawned. Further evidence:
- The e2e test now replays the legacy p12 against a real mutual-TLS server through both the TUI launch path and the replay command, with no `loadCheck` stub.
- Mutation M30 (re-adding an in-process `createSecureContext` to replay) breaks the new production integration test.
- **Recording still checks in-process**, as Decision 19 requires: `recording-launch.ts:94` passes `certificates.loadCheck`, `recording-certificate.ts:102-103` uses it, and M34 (skipping it) breaks 2 tests.
- **TUI replay** now also works with a legacy p12 after a failed relaunch, because the child always gets the flag.

### Completeness
| Metric | Value |
|--------|-------|
| Tasks total | 70 |
| Tasks complete | 70 |
| Tasks incomplete | 0 |

### Build & Tests Execution
**Build**: Passed (`pnpm build`, exit 0, no warnings; the round-1 pnpm lockfile warning is gone)

**Tests**: 3059 passed / 0 failed / 7 skipped (273 files passed, 2 skipped: the opt-in real keystore and real browser suites)
```text
pnpm quality       -> typecheck, lint:strict (0 warnings), format:check, knip, deps:check
                      (312 src modules, 632 test modules, no violations), vitest: exit 0
pnpm test:coverage -> 273 files, 3059 passed, 7 skipped: exit 0 (per-file thresholds met)
pnpm build         -> exit 0
```
All runs were headless. No test touched the real OS keystore or a real profile. These numbers match the gate recorded in `apply-progress.md`.

**Coverage**: all files 98.05% statements / 94.55% branches / 98.08% functions / 98.89% lines. Thresholds: per-file 85% statements and lines, 80% branches, 85% functions. Result: above.

### Spec Compliance Matrix
Prefixes: `U/` = `tests/unit/`, `I/` = `tests/integration/`, `E/` = `tests/e2e/`. Every cited test passed in this run. `Mxx` is a mutation from the TDD section that the tests caught. Rows changed since round 1 are marked **(r2)**.

#### certificate-vault (13 requirements, 54 scenarios)
| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Import with verification | Successful import | `U/certificate-vault/import-certificate.test.ts > stores the label and the exact inspected bytes, then empties the slot`; `U/certificate-vault/certificate-summary.test.ts > describes an entry with its status and no secret`; `I/composition/production-services.test.ts > keeps the certificate vault under the app data folder, with the injected key store` | COMPLIANT |
| Import with verification | Legacy encryption accepted | `I/certificate-vault/child-certificate-inspector.test.ts > accepts legacy RC2/3DES encryption because the child enables the provider`; `I/composition/production-replay-legacy-certificate.test.ts` and `E/certificate-vault/mtls-replay.test.ts` import `client-legacy.p12` through production services | COMPLIANT |
| Import with verification | Inspection failure before label | `import-certificate.test.ts > reports %s as %s before the inspector runs` (file-missing); `U/tui/tui-controller-certificates.test.ts > shows a failure inline, clears the password and stays on step 1` | COMPLIANT |
| Import with verification | Step 1 stores nothing | `import-certificate.test.ts > returns a token, a suggested label and a secret-free preview, storing nothing` | COMPLIANT |
| Import with verification | Save with edited label | `import-certificate.test.ts > stores the label and the exact inspected bytes...`; `tui-controller-certificates.test.ts > saves the edited label and selects the new entry in the list` | COMPLIANT |
| Import with verification | Save with invalid label keeps inspection | `import-certificate.test.ts > keeps the inspection after an invalid label so it can be saved again without re-reading` | COMPLIANT |
| Import with verification | Inspector environment | `U/certificate-vault/child-certificate-inspector.test.ts > drops NODE_OPTIONS, DEBUG and DEBUG_FILE and keeps the rest of the environment`, `> sends the pfx and password on stdin only` (M01) | COMPLIANT |
| Label rules | Label collision | `U/certificate-vault/certificate-label.test.ts > rejects a case-insensitive collision`; `import-certificate.test.ts > refuses a label that collides case-insensitively and changes nothing` | COMPLIANT |
| Label rules | Length bounds | `certificate-label.test.ts > trims and accepts 1 to 60 printable characters`, `> rejects 61 characters, empty and whitespace-only labels` | COMPLIANT |
| Label rules | Non-printable characters | `certificate-label.test.ts > rejects control characters inside the label` | COMPLIANT |
| Suggested label | Given name and surname | `U/certificate-vault/suggest-label.test.ts > joins the given name and surname` | COMPLIANT |
| Suggested label | CN with identifier | `suggest-label.test.ts > removes a trailing identifier from the CN` | COMPLIANT |
| Suggested label | Organization fallback | `suggest-label.test.ts > falls back to the organization, then to Certificate` | COMPLIANT |
| Suggested label | Last resort | same test | COMPLIANT |
| Suggested label | Identifier never leaks | `suggest-label.test.ts > never lets an identifier through` (M13) | COMPLIANT |
| Suggested label | Collision suffix | `suggest-label.test.ts > appends (2), (3) on collisions, ignoring case` | COMPLIANT |
| Path input normalization | Quoted path | `U/certificate-vault/typed-path.test.ts > removes surrounding single and double quotes` | COMPLIANT |
| Path input normalization | Escaped spaces on POSIX | `typed-path.test.ts > unescapes backslash escapes on POSIX only` | COMPLIANT |
| Path input normalization | Tilde | `typed-path.test.ts > expands a leading tilde with the injected home` | COMPLIANT |
| Path input normalization | Plain path unchanged | `typed-path.test.ts > trims and leaves a plain path unchanged` | COMPLIANT |
| Typed import failures | Wrong password | `I/certificate-vault/child-certificate-inspector.test.ts > reports a wrong password for a real container`; `import-certificate.test.ts > reports %s as %s`; `U/composition/certificate-messages.test.ts > words the fixed import failures` | COMPLIANT |
| Typed import failures | Not a certificate | `I/.../child-certificate-inspector.test.ts > reports garbage as not-a-certificate` | COMPLIANT |
| Typed import failures | Unsupported container | `I/.../child-certificate-inspector.test.ts > reports a legacy container as unsupported when the provider is not enabled` | COMPLIANT |
| Typed import failures | Missing and denied files | `I/certificate-vault/node-certificate-file-reader.test.ts > reports a missing file and a directory as file-missing`, `> reports an unreadable file as file-denied` (ran: macOS, not root); `certificate-messages.test.ts > never prints a password or key, and only file errors name the typed path` | COMPLIANT |
| Typed import failures | Too large | `import-certificate.test.ts > reports %s as %s before the inspector runs` (inspector never called); `node-certificate-file-reader.test.ts > accepts exactly 1 MiB and refuses one byte more` | COMPLIANT |
| Typed import failures | Messages are distinct and secret-free | `certificate-messages.test.ts > gives eleven distinct import messages`, `> never prints a password or key, and only file errors name the typed path` | COMPLIANT |
| Duplicate refused | Same certificate twice | `import-certificate.test.ts > refuses a certificate already in the vault, naming its label` | COMPLIANT |
| Duplicate refused | Same certificate, different container | same test (different bytes, same fingerprint) | COMPLIANT |
| Key custody | First import creates the key | `import-certificate.test.ts > creates exactly one 32-byte key on the first import and reuses it on the second`; `U/certificate-vault/vault-store.test.ts > creates one 32-byte key on the first write...` (M16) | COMPLIANT |
| Key custody | Key reused | same import test | COMPLIANT |
| Key custody | No keystore | `import-certificate.test.ts > fails with keystore-unavailable and writes no vault file` | COMPLIANT |
| Key custody | Reason per platform | `certificate-messages.test.ts > words the keystore failure per platform`, `> words every keystore reason on every platform without leaking` | COMPLIANT |
| Key custody | Key never in argv | `macos-keychain-key-store.test.ts > never puts the key in a command, an argument or the environment`; `linux-secret-tool-key-store.test.ts` and `windows-dpapi-key-store.test.ts > keeps the key out of every command, argument and environment` (M07, M24) | COMPLIANT |
| Encrypted storage at rest | Nothing secret in plaintext **(r2)** | `vault-store.test.ts > keeps the fingerprint, common name, label, passphrase and pfx out of the file bytes`; `E/.../mtls-replay.test.ts > keeps the passphrase, the pfx and the subject out of argv, env and every file on disk` | COMPLIANT |
| Encrypted storage at rest | Fresh IV per write | `vault-store.test.ts > seals every write with a fresh IV even when the content is unchanged` (M03) | COMPLIANT |
| Encrypted storage at rest | Tampered vault | `vault-store.test.ts > reports a tampered vault as unreadable and leaves the bytes alone`; `node-vault-crypto.test.ts > rejects a truncated tag and a wrong-length IV instead of accepting them` (M32) | COMPLIANT |
| Encrypted storage at rest | Master key lost | `vault-store.test.ts > reports a vanished key as key-missing, never makes a new one, and keeps the file` | COMPLIANT |
| List with validity status | Valid | `U/certificate-vault/certificate-status.test.ts > is valid when more than 30 calendar days remain`; `certificate-vault.test.ts > lists label, CN, expiry and status with the injected clock, without secrets` | COMPLIANT |
| List with validity status | Expiring soon boundary | `certificate-status.test.ts > is expiring-soon at exactly 30 calendar days and valid at 31` (M09) | COMPLIANT |
| List with validity status | Expiry instant equals now | `certificate-status.test.ts > is expired when the expiry instant equals now` (M10) | COMPLIANT |
| List with validity status | Expired | `certificate-status.test.ts > is expired when the expiry is before now and one ms later is not` | COMPLIANT |
| List with validity status | Empty vault needs no keystore | `certificate-vault.test.ts > is empty without touching the keystore when there is no vault file` | COMPLIANT |
| Rename | Rename applied **(r2)** | `I/composition/certificate-rename-recordings.test.ts > keeps both recordings on the same certificate, now under the new label`, `> leaves the recordings and their scripts byte-identical for a %s certificate` (valid) | COMPLIANT |
| Rename | Rename an expired certificate **(r2)** | `certificate-rename-recordings.test.ts > leaves the recordings and their scripts byte-identical for a %s certificate` (expired) | COMPLIANT |
| Rename | Rename an unused certificate | `U/composition/certificate-app-services.test.ts > renames and removes, and reports a missing id in plain words` | COMPLIANT |
| Rename | Rename collision | `certificate-vault.test.ts > accepts a case change of its own label but refuses a collision` | COMPLIANT |
| Rename | Unknown id | `certificate-vault.test.ts > fails with certificate-missing for an unknown id and writes nothing` | COMPLIANT |
| Delete | Delete removes the entry | `certificate-vault.test.ts > removes one entry and keeps the other` | COMPLIANT |
| Delete | Last delete removes the file | `certificate-vault.test.ts > deletes vault.json with the last entry, so listing needs no keystore` (M20) | COMPLIANT |
| Delete | Assignments survive deletion | `I/composition/cli-replay-certificate.test.ts > suggests assigning another certificate when the assigned one was deleted` (the assignment still resolves after the deletion) | COMPLIANT (indirect) |
| Delete | Unknown id | `certificate-vault.test.ts > remove > fails with certificate-missing for an unknown id and writes nothing` | COMPLIANT |
| Out of scope | Files only **(r2: re-rated)** | `import-certificate.test.ts > normalizes the typed path before reading` (the reader receives exactly the typed path) and `> returns a token...` (the inspector receives exactly those file bytes); by construction, `CertificateVaultDeps` has no OS certificate-store port or adapter (`deps:check` passes) | COMPLIANT (runtime for "the only input is a file path"; structural for "no OS store queried"; see SUGGESTION 2) |
| Secrets never leave the vault boundary | Import leaves no trace | `U/certificate-vault/child-certificate-inspector.test.ts > sends the pfx and password on stdin only`; `E/.../mtls-replay.test.ts > keeps the passphrase...` | COMPLIANT |
| Secrets never leave the vault boundary | Failure messages | `certificate-messages.test.ts > never prints a password or key...`; `U/certificate-vault/vault-errors.test.ts > carries the typed failure and only its kind in the error message` | COMPLIANT |

#### tui (8 requirements, 48 scenarios)
| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Certificates menu | List with status | `U/tui/certificates-screen.test.ts > lists label, common name, expiry and the status of each row` | COMPLIANT |
| Certificates menu | Empty vault | `certificates-screen.test.ts > shows the empty state with the import hint` | COMPLIANT |
| Certificates menu | Back | `tui-controller-certificates.test.ts > returns to the main menu on Esc from the list` | COMPLIANT |
| Import certificate flow | Masked password | `U/tui/field-view.test.ts > renders one bullet per typed character and never the value`; `certificates-screen.test.ts > step 1 shows the path and a masked password, never the value` | COMPLIANT |
| Import certificate flow | Wrong password inline | `tui-controller-certificates.test.ts > shows a failure inline, clears the password and stays on step 1` | COMPLIANT |
| Import certificate flow | Duplicate in step 1 | `tui-controller-certificates.test.ts > names the existing label for a duplicate and never asks for a label` | COMPLIANT |
| Import certificate flow | Suggested label prefilled | `tui-controller-certificates.test.ts > shows the suggested label prefilled and editable, with no password`; `certificates-screen.test.ts > step 2 hides an identifier that a common name carries` (M14) | COMPLIANT |
| Import certificate flow | Edited label saved | `tui-controller-certificates.test.ts > saves the edited label and selects the new entry in the list` | COMPLIANT |
| Import certificate flow | Label collision keeps step 1 | `tui-controller-certificates.test.ts > keeps step 2 and the token on an invalid or used label` | COMPLIANT |
| Import certificate flow | Password cleared after step 1 | `tui-controller-certificates.test.ts > inspects the typed path and password, then clears the password`, `> clears the password before the inspection settles` (M15) | COMPLIANT |
| Import certificate flow | Dragged path | `typed-path.test.ts > removes surrounding single and double quotes` (exact spec input); `import-certificate.test.ts > returns a token...` (quoted path read unquoted) | COMPLIANT (covered across layers) |
| Import certificate flow | Keystore unavailable | `tui-controller-certificates.test.ts > shows the %s failure inline and stores nothing`; `certificate-app-services.test.ts > turns a vault failure into its secret-free text` | COMPLIANT |
| Import certificate flow | Other typed failures | same table test, and `> shows a failure inline... stays on step 1` | COMPLIANT |
| Import certificate flow | Success selects the new entry | `tui-controller-certificates.test.ts > saves the edited label and selects the new entry in the list` | COMPLIANT |
| Import certificate flow | Cancel in step 1 | `tui-controller-certificates.test.ts > cancels with Esc: nothing stored, no password, back to the list` | COMPLIANT |
| Import certificate flow | Cancel in step 2 | `tui-controller-certificates.test.ts > discards the pending import on Esc` (M25) | COMPLIANT |
| Rename and delete certificate UX | Rename expired and used **(r2)** | `tui-controller-certificates.test.ts > renames a %s certificate` (expired, 2 assigned); `I/composition/certificate-rename-recordings.test.ts > leaves the recordings and their scripts byte-identical for a %s certificate` (expired, through the TUI's composed services) | COMPLIANT |
| Rename and delete certificate UX | Rename collision inline | `tui-controller-certificates.test.ts > prefills the current label and shows a collision inline` | COMPLIANT |
| Rename and delete certificate UX | Confirm shows usage | `tui-controller-certificates.test.ts > states how many recordings use it and defaults to keep`; `certificates-screen.test.ts > shows the delete prompt with the usage count and defaults to no` | COMPLIANT |
| Rename and delete certificate UX | Unused certificate | `certificates-screen.test.ts > words the usage count for one recording and for none` | COMPLIANT |
| Rename and delete certificate UX | Declined | `tui-controller-certificates.test.ts > states how many recordings use it and defaults to keep` | COMPLIANT |
| Library certificate action | Assign | `U/tui/tui-controller-certificate-assign.test.ts > assigns a certificate with the origins derived from the recording` | COMPLIANT |
| Library certificate action | Edit origins | `tui-controller-certificate-assign.test.ts > edits the stored origins and saves exactly the edited list` | COMPLIANT |
| Library certificate action | Unassign | `tui-controller-certificate-assign.test.ts > unassigns when "No certificate" is chosen`; `U/script-library/library-service-assign-certificate.test.ts > unassigns with null and regenerates the script` | COMPLIANT |
| Library certificate action | Invalid origin | `tui-controller-certificate-assign.test.ts > shows an inline error for %j and saves nothing` | COMPLIANT |
| Library certificate action | Paths stripped, separators | `U/tui/certificate-picker.test.ts > normalizes origins: paths stripped, separators, duplicates removed` | COMPLIANT |
| Library certificate action | Empty origins | `tui-controller-certificate-assign.test.ts > shows an inline error for %j and saves nothing` (`''`) | COMPLIANT |
| Library certificate action | Too many origins | `tui-controller-certificate-assign.test.ts > refuses 33 distinct origins and an expired certificate` | COMPLIANT |
| Library certificate action | Cancel | `tui-controller-certificate-assign.test.ts > cancels with Esc without changes` | COMPLIANT |
| Library certificate action | Empty library | `tui-controller-certificate-assign.test.ts > does nothing on an empty library` | COMPLIANT |
| Library certificate action | Stale assignment | `tui-controller-certificate-assign.test.ts > preselects "No certificate" and flags a stale assignment`; `U/tui/library-certificate.test.ts > states a stale assignment` | COMPLIANT |
| Certificate shown in the library | Label shown | `library-certificate.test.ts > shows the label and status of a valid assignment`; `certificate-app-services.test.ts > reads the vault once per load and joins label and status` | COMPLIANT |
| Certificate shown in the library | Missing or expired | `library-certificate.test.ts > warns about a missing and an expired certificate` | COMPLIANT |
| Certificate shown in the library | Status unknown | `library-certificate.test.ts > says the status is unknown when the vault could not be listed`; `I/composition/certificate-services.test.ts > marks the row unknown when the vault cannot be read` (M23) | COMPLIANT |
| Optional certificate when creating a recording | Default none | `U/tui/new-recording-certificate.test.ts > starts without a certificate when the picker is untouched` | COMPLIANT |
| Optional certificate when creating a recording | Prefilled origins | `new-recording-certificate.test.ts > cycles the certificate and prefills the https origin of the start URL` | COMPLIANT |
| Optional certificate when creating a recording | Expired refused on confirm | `new-recording-certificate.test.ts > refuses an expired certificate inline and does not start` | COMPLIANT |
| Optional certificate when creating a recording | Empty origins | `new-recording-certificate.test.ts > refuses the origins %j inline and does not start` | COMPLIANT |
| Optional certificate when creating a recording | Merge on save | `U/composition/recording-certificate.test.ts > adds the id and the user origins merged with the recorded ones`; `I/composition/certificate-services.test.ts > launches with the certificate and saves only its id and the merged origins` | COMPLIANT |
| Legacy provider relaunch | Relaunch once at start | `U/composition/relaunch-tui.test.ts > spawns exactly one child with inherited stdio, the flag and the guard`; `legacy-provider-relaunch.test.ts > sets the guard and drops DEBUG and DEBUG_FILE` (M11) | COMPLIANT |
| Legacy provider relaunch | Skip when flag present | `legacy-provider-relaunch.test.ts > skips when the flag is in the execution arguments`, `> skips when the flag is among other NODE_OPTIONS`; `run-tui-app.test.ts > runs in-process when the relaunch was skipped` | COMPLIANT |
| Legacy provider relaunch | Skip when guard set | `legacy-provider-relaunch.test.ts > skips when the guard is exactly 1`; `relaunch-tui.test.ts > does not spawn when the guard is set` | COMPLIANT |
| Legacy provider relaunch | Exit code propagated | `relaunch-tui.test.ts > propagates the exit code 3`; `run-tui-app.test.ts > returns the child exit code and builds nothing in this process` | COMPLIANT |
| Legacy provider relaunch | Death by signal | `legacy-provider-relaunch.test.ts > maps death by SIGTERM to 143 on POSIX`, `> maps death by signal to 1 on Windows` (M12) | COMPLIANT |
| Legacy provider relaunch | Signal handling | `relaunch-tui.test.ts > ignores SIGINT and forwards SIGTERM and SIGHUP`, `> also ignores SIGBREAK on Windows and none on POSIX` | COMPLIANT |
| Legacy provider relaunch | Spawn failure **(r2)** | `relaunch-tui.test.ts > runs in-process when the spawn event reports an error`, `> runs in-process when spawn throws`, `> never runs a second TUI when the child errors after it started` (M31); `run-tui-app.test.ts > remembers a failed spawn so only the legacy failure shows the notice` | COMPLIANT |
| Legacy provider relaunch | CLI never relaunches | `U/composition/dispatch-entry.test.ts > runs the command and never relaunches for a subcommand` (M26) | COMPLIANT |
| Certificate failure messages | Expired on replay | `U/tui/certificate-failures.test.ts > it.each(REPLAY_FAILURES)`; `I/composition/certificate-services.test.ts > refuses a replay whose certificate expired, before anything spawns` | COMPLIANT (see WARNING 2) |

#### recording-capture (3 requirements, 13 scenarios)
| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Optional certificate during recording | Certificate applied to origins | `I/recording-capture/patchright-browser-launcher.test.ts > offers the certificate to each listed origin and to no other` | COMPLIANT |
| Optional certificate during recording | No certificate | `patchright-browser-launcher.test.ts > adds no certificate key when none is given`; `I/composition/certificate-services.test.ts > keeps today's launch and sink when no certificate is chosen` | COMPLIANT |
| Optional certificate during recording | Several origins | `patchright-browser-launcher.test.ts > offers the certificate to each listed origin and to no other` | COMPLIANT |
| Optional certificate during recording | Secrets not persisted | `recording-certificate.test.ts > writes no passphrase or certificate bytes`; `certificate-services.test.ts > launches with the certificate and saves only its id and the merged origins` | COMPLIANT |
| Certificate preconditions at start | Expired blocks recording | `recording-certificate.test.ts > refuses an expired certificate, naming its label and expiry date`; `certificate-services.test.ts > refuses an expired certificate before any browser launches` | COMPLIANT |
| Certificate preconditions at start | Missing | `recording-certificate.test.ts > reports the vault failure $kind`; `certificate-services.test.ts > refuses a certificate the vault no longer holds` | COMPLIANT |
| Certificate preconditions at start | Expiring soon allowed | `recording-certificate.test.ts > starts with a warning when the certificate expires soon`; `certificate-services.test.ts > adds the expiring-soon warning to the live recording and still starts` | COMPLIANT |
| Certificate preconditions at start | Vault unreadable | `recording-certificate.test.ts > reports the vault failure $kind`, `> names the vault folder when the vault cannot be read` | COMPLIANT |
| Certificate preconditions at start | Key missing | `recording-certificate.test.ts > reports the vault failure $kind` | COMPLIANT |
| Certificate preconditions at start | Legacy provider unavailable | `recording-certificate.test.ts > fails with the legacy provider text and the relaunch notice`; `I/certificate-vault/node-tls-load-check.test.ts > maps a legacy container to legacy-provider-unavailable without the flag and loads it with the flag` (M34) | COMPLIANT |
| Certificate preconditions at start | Debug logging refused | `recording-certificate.test.ts > refuses while DEBUG is set, before the certificate is unlocked`, `> proceeds when DEBUG is empty`; `certificate-services.test.ts > refuses while DEBUG is set: no launch, no draft, nothing unlocked` (M06) | COMPLIANT |
| Recorded assignment on save | Merge | `recording-certificate.test.ts > adds the id and the user origins merged with the recorded ones` | COMPLIANT |
| Recorded assignment on save | No certificate | `recording-certificate.test.ts > leaves the recording untouched when no certificate was chosen` | COMPLIANT |

#### replay (3 requirements, 12 scenarios)
| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Spawn contract with a certificate | With assignment | `U/replay/replay-runner-certificate.test.ts > spawns with the legacy flag first and blanks the debug variables`, `> writes the hand-off line as the first stdin write, before any abort`, `> keeps the secret out of argv and env`; `U/composition/launch-replay.test.ts > regenerates, unlocks, plans and spawns with the hand-off on stdin` (M02, M29) | COMPLIANT |
| Spawn contract with a certificate | Without assignment | `replay-runner-certificate.test.ts > leaves an unassigned spawn without flag, debug blanks or stdin writes`; `cli-replay-certificate.test.ts > keeps an unassigned recording exactly as before without opening the vault` | COMPLIANT |
| Spawn contract with a certificate | Abort still works | `replay-runner-certificate.test.ts > writes the hand-off line as the first stdin write, before any abort`; `I/script-generation/certificate-script.test.ts > still aborts on a line that arrives in the same chunk as the hand-off` | COMPLIANT |
| Certificate fail-fast before spawn | Missing after deletion | `U/composition/client-certificate-launch.test.ts > turns the vault failure %j into one secret-free line`; `launch-replay.test.ts > spawns nothing and never plans when the certificate cannot be used`; `cli-replay-certificate.test.ts > suggests assigning another certificate...` | COMPLIANT |
| Certificate fail-fast before spawn | Expired | `client-certificate-launch.test.ts > refuses an expired certificate naming the label and the date` (M17); `certificate-services.test.ts > refuses a replay whose certificate expired, before anything spawns` | COMPLIANT |
| Certificate fail-fast before spawn | Vault unreadable | `client-certificate-launch.test.ts > turns the vault failure %j...`; `cli-replay-certificate.test.ts > names the vault folder when the vault cannot be read` | COMPLIANT |
| Certificate fail-fast before spawn | Key missing | `client-certificate-launch.test.ts > turns the vault failure %j...` (key-missing) | COMPLIANT |
| Certificate fail-fast before spawn | Keystore down | `client-certificate-launch.test.ts > turns the vault failure %j...`; `cli-replay-certificate.test.ts > gives the platform keystore reason when the keystore is unusable` | COMPLIANT |
| Certificate fail-fast before spawn | Legacy provider unavailable **(r2, amended scenario)** | `I/composition/production-replay-legacy-certificate.test.ts > spawns the child with the legacy flag and never loads the file in the CLI process` (M30); `I/script-generation/certificate-script.test.ts > fails fast on a legacy file without the legacy provider` (`::error`, no launch, exit 1); `U/script-generation/certificate-prelude.test.ts > names the label when the secure context cannot load the file` | COMPLIANT |
| Certificate fail-fast before spawn | Expiring soon proceeds | `client-certificate-launch.test.ts > warns once with the label and the days left when it expires soon`; `launch-replay.test.ts > adds the certificate warnings after the plan warnings` | COMPLIANT |
| Certificate fail-fast before spawn | Recovery after reassign | `launch-replay.test.ts > recovers once the failing certificate is replaced` | COMPLIANT |
| Certificate rejection by the server | Server rejects | `launch-replay.test.ts > shows a server rejection as a failed step and leaves the recording alone` | COMPLIANT |

#### script-generation (3 requirements, 10 scenarios)
| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Script uses the handed-over certificate | Assignment present | `U/script-generation/generate-script-certificate.test.ts > emits the import, the prelude and the wrapped launch when assigned` | COMPLIANT |
| Script uses the handed-over certificate | No identifying data in text | `generate-script-certificate.test.ts > contains no id, origin, label, CN or secret` | COMPLIANT |
| Script uses the handed-over certificate | No assignment | `generate-script-certificate.test.ts > leaves an unassigned script without node:tls or the certificate prelude`; the existing goldens are unchanged (M27 broke 6 golden tests) | COMPLIANT |
| Script uses the handed-over certificate | Hand-off applied to origins | `certificate-script.test.ts > gives each origin its own client certificate entry (modern file)`, `> loads a legacy file when the script runs with the legacy provider` | COMPLIANT |
| Script fails fast without hand-over data | Missing line | `certificate-script.test.ts > prints ::error and launches nothing on %s`; `certificate-prelude.test.ts > fails fast when stdin ends without a line` | COMPLIANT |
| Script fails fast without hand-over data | Timeout | `certificate-prelude.test.ts > fails fast when the line does not arrive in time` | COMPLIANT |
| Script fails fast without hand-over data | Malformed data | `certificate-prelude.test.ts > rejects %s without echoing the payload` (M18) | COMPLIANT |
| Script fails fast without hand-over data | Environment is not a channel | `certificate-script.test.ts > does not use a certificate-like value from the environment` | COMPLIANT |
| Hand-off before protocol | Order | `certificate-script.test.ts > still aborts on a line that arrives in the same chunk as the hand-off` | COMPLIANT |
| Hand-off before protocol | Unchanged without assignment | `certificate-script.test.ts > keeps the unchanged abort protocol for an unassigned script` | COMPLIANT |

#### script-library (6 requirements, 18 scenarios)
| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Certificate assignment in the recording schema | Round trip | `U/script-library/parse-certificate-assignment.test.ts > keeps the id and the origins in order`, `> round trips an assignment through JSON` | COMPLIANT |
| Certificate assignment in the recording schema | No secrets stored | `parse-certificate-assignment.test.ts > drops unknown keys so no label or fingerprint survives`; `recording-certificate.test.ts > writes no passphrase or certificate bytes` | COMPLIANT |
| Certificate assignment in the recording schema | Legacy file | `parse-certificate-assignment.test.ts > has no certificate field on a legacy file` | COMPLIANT |
| Certificate assignment in the recording schema | Invalid assignment | `parse-certificate-assignment.test.ts > refuses %s` (12 cases), `> rejects a recording whose assignment is invalid` | COMPLIANT |
| Assign and unassign certificate | Assign applied | `library-service-assign-certificate.test.ts > stores the assignment and keeps everything else` | COMPLIANT |
| Assign and unassign certificate | Unassign | `library-service-assign-certificate.test.ts > unassigns with null and regenerates the script` | COMPLIANT |
| Assign and unassign certificate | Normalization | `library-service-assign-certificate.test.ts > normalizes and de-duplicates before writing` | COMPLIANT |
| Assign and unassign certificate | Count bounds | `library-service-assign-certificate.test.ts > refuses %s without writing`, `> accepts 32 distinct origins` | COMPLIANT |
| Assign and unassign certificate | Non-https rejected | `library-service-assign-certificate.test.ts > refuses %s without writing` (M19) | COMPLIANT |
| Assign and unassign certificate | Concurrent assign and rename | `library-service-assign-certificate.test.ts > runs one after the other with a concurrent rename` | COMPLIANT |
| Assign and unassign certificate | Unknown slug | `library-service-assign-certificate.test.ts > fails for an unknown slug and writes nothing` | COMPLIANT |
| Origins derivation | Derived from events | `U/script-library/derive-certificate-origins.test.ts > lists https origins of the start url and navigations, first seen first` | COMPLIANT |
| Origins derivation | No https | `derive-certificate-origins.test.ts > is empty when only http, blank and invalid urls exist` | COMPLIANT |
| Assignment preserved across other operations | Rename keeps assignment | `library-service-assign-certificate.test.ts > is kept by rename and by changeBrowser` | COMPLIANT |
| Assignment preserved across other operations | Change browser keeps assignment | same test | COMPLIANT |
| Origin merging | Order and dedupe | `U/shared/certificate-assignment.test.ts > keeps the user entries first and drops duplicates` | COMPLIANT |
| Origin merging | Cap | `certificate-assignment.test.ts > caps 30 user origins plus 5 derived ones at 32, keeping the first two derived` | COMPLIANT |
| Library summaries expose the assignment | Count | `U/script-library/count-certificate-uses.test.ts > counts valid recordings assigned to the certificate` | COMPLIANT |

#### cli (3 requirements, 9 scenarios)
| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Certificate error output | Expired | `I/composition/cli-replay-certificate.test.ts > refuses an expired certificate with one stderr line and no child` | COMPLIANT |
| Certificate error output | Missing | `cli-replay-certificate.test.ts > suggests assigning another certificate when the assigned one was deleted` | COMPLIANT |
| Certificate error output | Vault unreadable | `cli-replay-certificate.test.ts > names the vault folder when the vault cannot be read` | COMPLIANT |
| Certificate error output | Keystore unavailable | `cli-replay-certificate.test.ts > gives the platform keystore reason when the keystore is unusable` | COMPLIANT |
| Certificate error output | No secrets in output | `cli-replay-certificate.test.ts > keeps every secret out of stdout and stderr on each failure` | COMPLIANT |
| Certificate replay success | Valid certificate **(r2)** | `cli-replay-certificate.test.ts > replays with the usual output and an empty stderr for a valid certificate`; `E/.../mtls-replay.test.ts > replays modern and legacy certificates through the replay command` (no stub); `production-replay-legacy-certificate.test.ts` (real production source, legacy p12) | COMPLIANT |
| Certificate replay success | Expiring soon | `cli-replay-certificate.test.ts > prints exactly one warning with the label and the days left when it expires soon` | COMPLIANT |
| CLI never relaunches or manages certificates | One replay child only | `cli-replay-certificate.test.ts > hands the certificate over on stdin of the one replay child only`; `dispatch-entry.test.ts > runs the command and never relaunches for a subcommand` | COMPLIANT |
| CLI never relaunches or manages certificates | No certificate subcommand | `cli-replay-certificate.test.ts > exits 2 with usage on stderr for a certificate subcommand` | COMPLIANT |

**Compliance summary**: 164/164 scenarios compliant (39/39 requirements). None are untested, partial or failing.

### Correctness (Static Evidence)
| Requirement area | Status | Notes |
|---|---|---|
| Import (two steps, pending token, inspector child) | Implemented | Unchanged since round 1 |
| Key custody | Implemented | macOS `security -i` and `find-generic-password`; Windows DPAPI CurrentUser through PowerShell `-EncodedCommand`; Linux `secret-tool`; key on stdin; read-back verified; no fallback key file |
| Encrypted storage | Implemented | AES-256-GCM, 12-byte random IV per write, key-id AAD, now with `authTagLength: 16` and explicit 12/16-byte IV/tag checks (`node-vault-crypto.ts:34-42`); private writes 0600/0700 |
| Script and replay | Implemented | Neither replay path loads the pfx in-process (`client-certificate-launch.ts` no longer has `loadCheck`). The child gets `[--openssl-legacy-provider, script]`, blank DEBUG/DEBUG_FILE and the hand-off on stdin, and its `tls.createSecureContext` pre-check reports an unloadable certificate before any browser exists |
| Recording | Implemented | DEBUG guard, unlock, then the in-process load check (`recording-launch.ts:94`, `recording-certificate.ts:102-103`) and the relaunch notice, as Decision 19 requires |
| TUI | Implemented | Unchanged since round 1 |
| Relaunch | Implemented | Now decided on the child `spawn` event: an `error` after the spawn waits for `exit` instead of starting a second TUI |

### Coherence (Design)
| Decision | Followed? | Notes |
|---|---|---|
| 1-8 | Yes | |
| 9 TUI relaunch / CLI | Yes (amended) | "Neither replay path (TUI or CLI) loads the file in-process" was added in cad2ac0 and is now true; the CLI only decrypts and spawns |
| 10-18 | Yes | |
| 19 Use-time order | Yes (amended) | Replay: regenerate, unlock, plan, spawn. The in-process load check is for recording only |
| 20-25 | Yes | |
| Failure kinds text | Mostly | The "Use-time kinds" paragraph and the `legacy-provider-unavailable` table row still read as if replay and the CLI raise this kind with the relaunch notice; on replay the text now comes from the child, without a notice (SUGGESTION 1) |
| Architecture rules | Yes | `deps:check` passes, no cross-feature imports, pure domain, Patchright the only runtime dependency, no rule config edited |

### Security Review (owner core requirement)
| Check | Result | Evidence |
|---|---|---|
| Passphrase/pfx never in argv or env | Pass | Scratch re-run: "passphrase/pfx in argv or env: false"; e2e scan; replay-runner tests; keystore adapters (M07, M24) |
| Never in logs, error messages, `recording.json`, `script.mjs` or TUI frames | Pass | Unchanged since round 1 (M14, M15, M18) |
| Vault metadata not in plaintext | Pass | New `vault-store.test.ts` check covers fingerprint, CN, label, passphrase and pfx |
| DEBUG refused before unlock (in-process); inspector env stripped; replay DEBUG blanked | Pass | M06, M01, M02, M11 |
| AES-256-GCM, fresh IV, AAD, pinned tag length | Pass | M03, M04, M05, M32 |
| File modes 0600/0700 | Pass | M08 |
| Master key only in the OS keystore (Windows DPAPI blob only) | Pass | |
| Helpers get secrets on stdin only | Pass | |
| Nothing manual at run time | Pass | The CLI and TUI replay a legacy FNMT p12 with no flag or environment set by hand (scratch re-run, e2e, new integration test) |

### Owner Requirements
| Requirement | Result |
|---|---|
| Two-step import, prefilled editable suggested label without DNI/NIF | Met |
| Rename any time, any status and assignment, recordings untouched | Met (now proven byte-identical) |
| Expiring soon = 30 calendar days | Met |
| Certificate optional when recording (default none) | Met |
| Library `c` assigns, unassigns and edits origins | Met |
| Replay (TUI and CLI) loads the assigned certificate automatically and fails fast | Met |
| Legacy FNMT p12 works | Met: import, TUI record and replay, and CLI replay |

### AGENTS.md Rules
| Rule | Result |
|---|---|
| Architecture, lint limits, kebab-case, no `console` in `src/`, Patchright only | Pass |
| Tests headless, no real keystore or profiles | Pass (the new `ProductionOptions.spawner` seam keeps the production integration test off real scripts) |
| Conventional commits, no AI attribution | Pass (41 feature commits, all conventional; 7 merges) |
| Version per `release-impact-policy.ts` | Pass (`origin/main` 0.2.0 to 0.3.0, minor for a feature) |
| Update with `git merge main`, never rebase | Pass (`origin/main` merged; the `-s ours` merge of the squash f437a53 is tree-neutral because f437a53 has ab2dc26's tree) |
| Worktree hygiene | Pass |

### TDD Compliance
| Check | Result | Details |
|---|---|---|
| TDD evidence reported | Partial | The remediation table in `apply-progress.md` gives RED evidence for every remediation commit; phases 0-10 still lack per-task RED evidence (WARNING 1) |
| All tasks have tests | Yes | 65 new and 17 modified test files |
| RED confirmed (tests exist) | Yes | |
| GREEN confirmed (tests pass) | Yes | |
| Triangulation adequate | Yes | Valid and expired for rename; 4- and 15-byte tags and 8- and 16-byte IVs; modern and legacy through both replay paths |
| Safety net for modified files | Yes | |

**Mutation check**: 35 temporary production mutations, each reverted with `git checkout` right away. `git status` is clean except for this report.
- **Round 1, re-run on the new head:** all 29 caught. M22, which survived in round 1, is now caught.
- **New this round:**

| # | Mutation | Result |
|---|---|---|
| M30 | Replay loads the pfx in-process again (`createSecureContext` in `prepare`) | caught (production legacy integration test) |
| M31 | An `error` after `spawn` starts a second TUI | caught |
| M32 | No tag/IV length pinning (explicit check and `authTagLength` removed) | caught |
| M33 | Explicit IV/tag check removed, `authTagLength` kept | survived. This is an equivalent mutation: GCM authentication already rejects any IV change and `authTagLength` rejects short tags, so the explicit check is defence in depth and changes no outcome |
| M34 | Recording skips the in-process load check | caught (2) |

**TDD Compliance**: 5/6 checks passed (evidence partial for the original phases). 34/35 mutations were caught, and the one survivor changes no behavior.

### Test Layer Distribution
| Layer | Tests (new files) | Files | Tools |
|---|---|---|---|
| Unit | 490 | 51 new (+15 modified) | Vitest, fakes, memory vault |
| Integration | 66 (1 opt-in skipped) | 13 new (+2 modified) | Vitest, real `node` children, fixtures |
| E2E | 5 | 1 | Vitest, headless Patchright, local mutual-TLS server, no stubs |
| **Total** | **561** | **65 new + 17 modified** | |

### Changed File Coverage
Changed source files not listed are at 100% lines, including `client-certificate-launch.ts`, `relaunch-tui.ts` and `node-vault-crypto.ts`. Type-only files are excluded.
| File | Line % | Branch % | Uncovered Lines | Rating |
|---|---|---|---|---|
| `src/certificate-vault/adapters/node-vault-file.ts` | 92.3 | 66.66 | 19 | Acceptable |
| `src/tui/application/recording-flow.ts` | 93.24 | 88.88 | 40, 52, 118, 133, 192 | Acceptable |
| `src/certificate-vault/adapters/write-private-file.ts` | 94.44 | 100 | 42-43 | Acceptable |
| `src/certificate-vault/adapters/node-certificate-file-reader.ts` | 94.73 | 87.5 | 31 | Acceptable |
| `src/tui/render/render-app.ts` | 95.23 | 92.85 | 41 | Excellent |
| `src/composition/create-production-services.ts` | 96.42 | 100 | 98 | Excellent |
| `src/tui/application/tui-controller.ts` | 96.9 | 89.18 | 111, 126, 237 | Excellent |
| `src/tui/domain/reduce-certificates.ts` | 96.96 | 82.35 | 173 | Excellent |
| `src/tui/application/library-flow.ts` | 97.1 | 91.66 | 139, 167 | Excellent |
| `src/tui/application/certificates-flow.ts` | 97.22 | 92.85 | 145-146 | Excellent |
| `src/replay/application/replay-runner.ts` | 98.21 | 94.44 | 97 | Excellent |

**Average changed-file line coverage**: 99.06% (2100/2120 lines).

### Assertion Quality
No tautologies, no orphan empty-collection checks, no ghost loops, no `vi.mock`, no CSS-class or lone `toBeDefined`/`toBeTruthy` assertions. The round-1 weak assertion (`import-certificate.test.ts:229-230`) now checks the exact error and that it is not a `VaultFailure`. The round-1 `loadCheck` stubs are gone from the e2e and CLI tests.

**Assertion quality**: 0 CRITICAL, 0 WARNING

### Quality Metrics
**Linter**: No errors (`lint:strict`, 0 warnings)
**Type Checker**: No errors

### Round-1 findings: status
| Round-1 finding | Status |
|---|---|
| CRITICAL 1: CLI refuses legacy p12 | **Resolved** (cad2ac0; scratch re-run, e2e without stubs, new integration test, M30) |
| WARNING 1: slot clear not pinned (M22) | **Resolved** (5c316cd; M22 now caught) |
| WARNING 2: 5 PARTIAL scenarios | **Resolved**: rename x3 (8812d58), CLI valid certificate (cad2ac0); "Files only" re-rated COMPLIANT on its runtime path assertions plus structural absence (SUGGESTION 2) |
| WARNING 3: strict TDD evidence partial | **Open** (WARNING 1 below; the remediation itself has RED evidence) |
| WARNING 4: behind `origin/main` | **Resolved** (914633d, 20456ed; no src change) |
| WARNING 5: TUI failure display uses fake strings | **Open** (WARNING 2 below) |
| WARNING 6: pnpm lockfile warning | **Resolved** (no warning this run) |
| SUGGESTION 1: GCM tag/IV length | **Resolved** (7e6d544) |
| SUGGESTION 2: relaunch `spawn` event | **Resolved** (867964b) |
| SUGGESTION 3: fingerprint in `vault.json` | **Resolved** (a51b8e3) |
| SUGGESTION 4: rename with real recordings | **Resolved** (8812d58) |
| SUGGESTION 5: stale gate numbers | **Resolved** (83f3f5a; numbers match this run) |

### Issues Found
**CRITICAL**: None

**WARNING**:
1. Strict TDD evidence is still partial for phases 0-10: only 11.1-11.3 and the remediation commits record RED evidence, and the feature commits bundle tests with code. This is offset by 34/35 mutations caught, with the one survivor changing no behavior.
2. `tests/unit/tui/certificate-failures.test.ts:14-26` injects the final message strings through fake services. The real failure-to-text chain is proven at the composed service level, not in a TUI frame.
3. **The replay and CLI specs were amended during remediation (cad2ac0).** The owner should confirm this as an intended contract change.
   - **What changed:** `legacy-provider-unavailable` left the pre-spawn fail-fast set (`specs/replay/spec.md` requirement and scenario; `specs/cli/spec.md` "Certificate error output"). When the Node.js build truly lacks the legacy provider, a child is now spawned and its pre-check fails before any browser exists.
   - **Side effect:** the browser profile is already planned or copied before that failure; it is still released afterwards.
   - **Status:** consistent with the updated design 9/19 and recorded in `apply-progress.md`. It is not a defect.

**SUGGESTION**:
1. Align the design.md "Use-time kinds" paragraph (around line 93) and the `legacy-provider-unavailable` row of the failure table (around line 85): on replay the text now comes from the child's `::error` without the relaunch notice; the notice applies to recording only.
2. Add an explicit runtime check for the "Files only" scenario, for example a spy command runner asserting that an import runs only the inspector child, so the "no OS store queried" half does not rely on structure.
3. Cover the remaining uncovered lines in the table above (informational).

### Verdict
PASS WITH WARNINGS
CRITICAL 1 is fixed and confirmed through the production wiring. Every round-1 finding is resolved or reduced to a non-blocking note. 70/70 tasks are done, 164/164 scenarios have passing tests, and quality, coverage and build are green.
