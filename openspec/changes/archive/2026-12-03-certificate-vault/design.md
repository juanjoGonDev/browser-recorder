# Design: Certificate vault

## Technical Approach

The new feature `src/certificate-vault/` owns key custody, the encrypted vault,
the import check and the use-time checks. Only `src/composition/` joins it to
other features. A replay unlocks the certificate in the parent and hands it to
the script child on the first stdin line. A recording runs Patchright in the
TUI process, which relaunches itself once with `--openssl-legacy-provider`.
`recording.json` stores only `certificate: { id, origins }`, an optional field
on schema v2. Secrets travel only on stdin. They never appear in argv, env,
`recording.json`, `script.mjs`, logs or messages, and they are on disk only
inside the encrypted vault. The dependency-cruiser rules stay untouched, and no
runtime dependency is added.

## Architecture Decisions

| # | Decision | Choice | Rejected (why) |
|---|---|---|---|
| 1 | Vault file (R2) | The vault is ONE file, `<appDataRoot>/certificates/vault.json`; Windows adds `master-key.dpapi` beside it. The whole vault is one AES-256-GCM ciphertext: metadata, pfx and passphrase, so FNMT subjects with the DNI are encrypted too. Import, rename and delete each rewrite `vault.json` with a fresh IV. Deleting the last entry removes `vault.json`, so an empty vault never needs the keystore. A tampered or undecryptable vault gives `vault-unreadable`; a key gone from the keystore gives `key-missing`. In both cases no entry is used and the file is left untouched | Index plus per-entry blobs (orphans, multi-file atomicity) |
| 2 | Envelope | `{format,version:1,keyId,iv,tag,data}` in base64. The IV is 12 random bytes. AAD = `browser-recorder/certificate-vault/v1/<keyId>`. `keyId` = the first 16 hex chars of HMAC-SHA256(key, `browser-recorder/certificate-vault/key-id`). An unknown format or version, malformed JSON, a key id mismatch or a failed tag all give `vault-unreadable` | No key id (a reset keystore would look like corruption) |
| 3 | Master key | 32 random bytes, stored as base64. Created at `commitImport` only, when no `vault.json` exists and the keystore has no key. Cached in memory for the process. There is no plaintext fallback | A key derived from a user password |
| 4 | Keystores (R16) | **macOS**: `/usr/bin/security -i` with the add command on stdin; reads with `find-generic-password -a certificate-vault -s browser-recorder -w`, where exit 44 means "none". **Windows**: `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoLogo -NoProfile -NonInteractive -EncodedCommand <static script>`, key base64 on stdin, DPAPI CurrentUser with a fixed entropy. **Linux and others**: `secret-tool store/lookup service browser-recorder account certificate-vault` with stdin; exit 1 with empty stdout and stderr means "none". Every save is verified by reading the key back. Failures map to `keystore-unavailable{reason: tool-missing\|locked\|denied\|timed-out\|failed\|verify-mismatch}` | keytar or native modules (new dependency); the key in argv |
| 5 | Process seam | `CommandRunner` in `certificate-vault/adapters/command-runner.ts`: `shell:false`, `windowsHide`, an explicit `env`, stdin written then closed, timeout kill, output capped at 64 KiB, typed outcome. Keystore helpers get the parent env | Each adapter spawning by itself |
| 6 | Inspector (R15) | A short-lived child runs `process.execPath --openssl-legacy-provider -e <INSPECTOR_SOURCE>`. Its env drops `NODE_OPTIONS`, `DEBUG` and `DEBUG_FILE`. Stdin carries pfx and passphrase as JSON, then EOF; stdout carries one JSON line; timeout 15 s. The leaf certificate is read through the documented `tls.TLSSocket#getCertificate().raw` on a server-side socket built over the secure context, then parsed with `X509Certificate` using `validFromDate` and `validToDate`. The Phase 0 spike (Node 22.23.1, OpenSSL 3.6.2 fixtures) confirmed that the documented route returns the client leaf, not the CA, without a handshake, for modern and legacy (with the flag) pfx files, so the undocumented `secureContext.context.getCertificate()` fallback is NOT used; `tests/integration/certificate-vault/leaf-route.test.ts` pins the route. The source is a CommonJS string in `adapters/inspector-source.ts`, so it is in `dist/` after `pnpm build` with no build change | A shipped `.mjs` (tsc does not copy it; knip and depcruise exceptions); in-process inspection; a JS PKCS#12 parser |
| 7 | Script text (R3) | Only when the recording has an assignment, `generateScript` emits `import tls from 'node:tls'`, a fixed comment and `certificatePrelude`, and launches through `openContext(withClientCertificates(chromium, certificates), display)`. The wrapper adds `clientCertificates` (one entry per origin), so `launchPrelude` stays byte-identical. An assigned script always reads the hand-off from the first stdin line (`readable` + `unshift`, 10 s, 2 MiB) and fails fast with `::error - "..."` and exit 1 on a missing line, an early stdin end or a timeout. This happens before any temporary profile or browser exists, and later lines stay for `onAbort`. A `tls.createSecureContext` pre-check maps a failure to the legacy-provider-unavailable text, which names the label. There is NO `BROWSER_RECORDER_CERTIFICATE_HANDOFF` env var. The script contains no certificate id, label, CN, fingerprint, origins or secret | Env var hand-off (inherited by Chromium, `/proc/environ`, Windows 32767-char limit); temp file; argv; IPC |
| 8 | Replay spawn | Unassigned recordings keep a byte-identical script and an unchanged spawn (argv and env). Assigned recordings spawn with argv `[--openssl-legacy-provider, scriptPath]` and env `DEBUG=''`, `DEBUG_FILE=''`, keeping `NODE_OPTIONS` (see the Threat Matrix). The first stdin write is the hand-off line. `withScriptCheck` checks the last argument | Flag on every replay |
| 9 | TUI relaunch (R13, R1) | Lives in `src/composition/`; `src/main.ts` only dispatches. In TUI mode, before the TUI starts, the TUI relaunches once with `--openssl-legacy-provider`. It skips when the flag is in `process.execArgv` or `NODE_OPTIONS`, or when the guard `BROWSER_RECORDER_LEGACY_PROVIDER=1` is set. The child gets inherited stdio and the guard, and its env has `DEBUG` and `DEBUG_FILE` removed. The parent ignores SIGINT (and SIGBREAK on win32) and forwards SIGTERM and SIGHUP. The child's exit code is propagated; death by signal n gives exit 128+n on POSIX and 1 on win32. A spawn error runs the TUI in-process and remembers a one-line notice; the notice is shown only if a certificate recording later fails with `legacy-provider-unavailable`. CLI mode never relaunches: it only decrypts (AES-GCM) and spawns the replay child. Neither replay path (TUI or CLI) loads the file in-process; a legacy certificate is loaded only by the child, whose `tls.createSecureContext` pre-check reports the legacy-provider-unavailable text and exits 1 | `env -S` shebang (npm Windows shims); relaunch only for non-empty vaults; recording in a child |
| 10 | Debug guard (R1) | Patchright `pw:channel` logs print launch options, pfx and passphrase included. A certificate recording that would run in-process with `DEBUG` non-empty (guard set, flag already present, relaunch spawn failed) is refused with `debug-logging-enabled` before unlocking | Scrubbing logs |
| 11 | Schema (R10) | Optional `certificate: {id, origins}` on schema v2. The strict parse is used only when reading `recording.json`: `id` must match `^[A-Za-z0-9-]{1,64}$`, and `origins` must have 1–32 entries, each already normalized. `LibraryService.assignCertificate(slug, assignment \| null)` is ONE operation, and `null` unassigns. It normalizes (lowercase scheme and host, drop the default port, strip path, query and fragment) and de-duplicates with the shared helpers BEFORE writing; a non-https origin fails without writing. Then it rewrites `recording.json` and `script.mjs`, serialized like `changeBrowser` | v3 bump (breaks rollback) |
| 12 | Origins (R9, R16) | Shared kernel `certificate-assignment.ts`: `normalizeOrigin`; `parseOriginsText`, which accepts commas or whitespace as separators and strips paths rather than rejecting them; `mergeOrigins`, which keeps the user's entries first, then the derived ones, de-duplicated and capped at 32. `deriveCertificateOrigins` (script-library) returns the https origins of `startUrl` plus `goto`, `wait-for-url` and `page-opened`. Each assignment has 1–32 origins. Empty origins in the form or the library editor give an inline error and nothing is saved | Host wildcards (Patchright matches origins exactly) |
| 13 | Two-step import (R6') | **Step 1** (`prepareImport`): normalize the typed path (R21), read the file (at most 1 MiB), inspect, and check for a duplicate fingerprint. The duplicate check decrypts only if `vault.json` exists, so step 1 can also give `key-missing`, `vault-unreadable` or `keystore-unavailable`. Every `file-*`, `wrong-password`, `not-a-certificate`, `unsupported` and `duplicate` failure is reported here, before any label is asked. **Step 2** (`commitImport`): a label field PREFILLED with `suggestLabel(subject, existingLabels)` and fully editable. The label is validated (1–60 printable characters, unique case-insensitively; empty or colliding gives `invalid-label` inline, and step 1 is kept). Then the key is ensured, the duplicate is re-checked, and the vault is encrypted and written. Cancel at any step discards everything | Asking for the label before the file is read (superseded R6) |
| 14 | Step 1 to step 2 hand-off | An opaque pending-import token held by the vault service. `prepareImport` keeps ONE in-memory slot `{token (random UUID), pfxBase64, passphrase, inspection}` and returns only the token, the suggested label and a secret-free preview (CN, expiry, status). `commitImport(token, label)` stores exactly those bytes and empties the slot. The slot is also emptied by `discardImport(token)`, a new `prepareImport` and process exit. The TUI discards it whenever the import mode closes (cancel, screen change, quit). An unknown token is a programming error (plain `Error`) for `commitImport`, so the closed set of import kinds stays unchanged; `discardImport` with an unknown or stale token is a no-op, because the TUI may discard after another step already replaced the slot | Stateless re-inspect. It would keep the password in TUI state through step 2, against R6' "cleared when leaving step 1". It would also read the file twice, so the stored bytes could differ from the previewed ones, and spawn a second inspector. The token keeps the secret in the same process for the same duration, never in state or render |
| 15 | Suggested label (R6') | Pure `suggestLabel` reads the subject string (`GN`, `SN`, `CN`, `O`). It uses givenName + surname when both exist. Otherwise it uses the CN with a trailing ` - <identifier>` removed (optionally `NIF `, then an 8–10 character alphanumeric token containing a digit). Otherwise `O`, otherwise `Certificate`. A candidate that still contains a DNI/NIE/NIF-like token anywhere falls to the next rule, so the identifier never appears. A collision appends ` (2)`, ` (3)`… within 60 characters | Defaulting to the raw CN (leaks the DNI) |
| 16 | Rename (R6'') | Available at any time from the certificates list, for every status (valid, expiring-soon, expired) and whether or not recordings use it. Assignments reference the id, so renaming never touches recordings. The label rules apply; an unknown id gives `certificate-missing` | Blocking rename for assigned certificates |
| 17 | Expiry (R12) | `daysLeft` = whole UTC calendar days from today's UTC date to `validTo`'s UTC date. Expired iff `validTo <= now`; expiring-soon iff not expired and `daysLeft <= 30`; otherwise valid. The clock is injected. An expired certificate blocks recording and replay, and choosing one in a picker is refused on confirm. Expiring-soon only warns | — |
| 18 | Library join (R11) | `certificate-app-services.ts` joins ONE `vault.list()` per library load into the rows: label plus a status marker (valid, expires in n days, expired, missing). The join is skipped when no row has an assignment. On any vault failure the library still loads, and rows with an assignment show "certificate status unknown". That failure is reused for 30 s, so the 2 s refresh never spawns keystore helpers repeatedly. The usage count comes from library summaries (valid recordings only) | A vault lookup per row |
| 19 | Use-time (R5, R14) | Replay: regenerate, unlock, plan the browser, spawn. Recording (the only in-process load check, because Patchright runs in the TUI process): debug guard, unlock, in-process load check, draft, plan, launch. Delete keeps assignments; their replays fail with `certificate-missing` until reassigned. Rename or delete of an unknown id gives `certificate-missing` | Checking after the profile copy |
| 20 | Private writes | Own `writePrivateFile`: folder `0700`, temp file opened `wx` with mode `0600`, fsync, rename with the Windows EPERM/EBUSY retry, temp removed on failure. On Windows the per-user `%LOCALAPPDATA%` ACL applies | Reusing script-library's writer (no-cross-feature) |
| 21 | Concurrency | One in-process write chain. Across processes the last writer wins; only the TUI writes | Lock files |
| 22 | Line budget (R19) | `certificate-app-services.ts`: TUI certificate services, library join, `assignCertificate` wiring, `suggestedOrigins`. `recording-certificate.ts`: recording wiring, debug guard, sink wrapper that merges origins on save. `certificate-prelude.ts`: all script certificate code. In the TUI, `Handlers` moves to `application/intent-handlers.ts`; per-screen submit/cancel/confirm/report move to `screen-router.ts`; the reducer `Handlers` type moves to `domain/reducer-handlers.ts`; keys move to `keymap-certificates.ts` (`tui-controller.ts` is at 307 raw lines) | Growing capped files |
| 23 | Masked input | `FieldSpec.isMasked` renders `•` per character. The reducer empties the password when step 1 is submitted (before the await). The password is also emptied on cancel and on any screen change, and the step 2 state has no password field | — |
| 24 | Typed path (R21, R18) | Pure `normalizeTypedPath(text, home, platform)` accepts a drag-and-drop paste. It trims the text and removes surrounding single or double quotes. It unescapes backslash-escaped characters on POSIX only. It expands a leading `~` with the injected `home` | Rejecting quoted or escaped paste |
| 25 | Out of scope (R21) | Discovering certificates installed in the OS store (macOS Keychain, Windows store, NSS). macOS `security export` cannot export a single identity and would export all of them | — |

## Data Formats

- **`vault.json`** (mode 0600, folder 0700):
  `{"format":"browser-recorder-certificate-vault","version":1,"keyId","iv","tag","data"}`.
- **Plaintext `data`**:
  `{"entries":[{"id","label","subject","commonName","issuer","validFrom","validTo","fingerprint256","importedAt","pfx":"<b64>","passphrase"}]}`.
  The `id` is a UUID and dates are ISO 8601.
- **Inspector stdout**:
  `{"kind":"ok","subject","issuer","validFrom","validTo","fingerprint256"}`, or
  `{"kind":"wrong-password"|"not-a-certificate"|"unsupported"}`. The child
  classifies `mac verify failure` as `wrong-password`;
  `ERR_CRYPTO_UNSUPPORTED_OPERATION` as `unsupported`; anything else as
  `not-a-certificate`. Output that is not valid JSON, has an unknown kind or
  arrives after a timeout is also `not-a-certificate`.
- **Hand-off line** (stdin only):
  `{"version":1,"certificate":{"label","pfx":"<b64>","passphrase","origins":[...]}}\n`.

## Failure Kinds and Texts

The texts are secret-free and never contain the certificate's source path. The
exception is `file-missing` and `file-denied`, which may name the path the user
typed. Recovery texts may name the vault folder (R8). Texts name the label when
it is known.

| Kind | Where | Text |
|---|---|---|
| `wrong-password` | import step 1 | The password does not open this certificate. |
| `not-a-certificate` | import step 1 | This file is not a .p12/.pfx certificate with its private key. |
| `unsupported` | import step 1 | This certificate uses an encryption this Node.js cannot read. |
| `file-missing` | import step 1 | No file at `<typed path>`. |
| `file-denied` | import step 1 | `<typed path>` cannot be read: permission denied. |
| `file-too-large` | import step 1 | The file is larger than 1 MiB; a .p12/.pfx certificate is much smaller. |
| `duplicate{label}` | import step 1 (re-checked at step 2) | This certificate is already in the vault as "`<label>`". |
| `invalid-label` | import step 2, rename | Enter a label of 1 to 60 printable characters. / A certificate named "`<label>`" already exists. |
| `keystore-unavailable{reason}` | all | macOS: The macOS keychain could not be unlocked (or: access to it was denied); unlock the login keychain and try again. Windows: Windows DPAPI could not protect or unprotect the vault key for this user. Linux: No Secret Service is available; install libsecret-tools and run a keyring such as GNOME Keyring. |
| `key-missing` | all | The vault key is gone from the `<keystore>`. Delete `<vault folder>` and import the certificates again. |
| `vault-unreadable` | all | The certificate vault cannot be decrypted. Delete `<vault folder>` and import the certificates again. |
| `certificate-missing` | use, rename, delete | The certificate assigned to "`<recording>`" is no longer in the vault. Assign one with c in the library. |
| `certificate-expired` | use | The certificate "`<label>`" expired on `<YYYY-MM-DD>`. Import the renewed one and assign it with c in the library. |
| `legacy-provider-unavailable` | use | The certificate "`<label>`" uses legacy encryption and this Node.js cannot load the OpenSSL legacy provider. Re-export it with AES-256 or use a Node.js build that includes the legacy provider. On recording the parent's in-process check adds the relaunch notice when it applies; on replay the script's own pre-check prints this text without the notice. |
| `debug-logging-enabled` | recording | Recording with a certificate is refused while DEBUG is set, because Patchright debug logs would print the certificate and its password. Unset DEBUG and start browser-recorder again. |

**Import kinds.** The closed set (R4) is `wrong-password`, `not-a-certificate`,
`unsupported`, `file-missing`, `file-denied`, `file-too-large`,
`duplicate{label}`, `invalid-label`, `keystore-unavailable{reason}`,
`key-missing` and `vault-unreadable`. A label collision is `invalid-label`.

**Use-time kinds.** For recording, replay and the CLI they are
`certificate-missing`, `certificate-expired`, `vault-unreadable`,
`key-missing`, `keystore-unavailable` and `legacy-provider-unavailable`.
Recording adds `debug-logging-enabled`. Recording detects
`legacy-provider-unavailable` in the parent before launching; replay (TUI and
CLI) never loads the pfx in the parent, so the spawned script reports it from
its own pre-check and exits 1 before any browser opens.

**Other script and warning texts.**

- **Hand-off failure** (script): "browser-recorder did not hand over the client
  certificate."
- **Expiring soon**: "The certificate "`<label>`" expires in `<n>` days." The
  CLI prints this as at most one stderr warning line.

## TUI Behavior (R17)

- **Certificates screen**: list rows show label, CN, expiry and status, and
  the screen has import, rename and delete modes. The empty list says "No
  certificates yet. Press i to import a .p12 or .pfx file." Rename (`r`) works
  on any row. The delete confirmation shows how many recordings use the
  certificate.
- **Import**: a two-step mode.
  - Step 1 state is `{step:'source', path, password (masked), focus}`.
  - Step 2 state is `{step:'label', token, label (prefilled), preview}`. It
    shows the CN, the expiry and the status read-only, and has no password.
  - Step 1 errors stay on step 1, and `invalid-label` stays on step 2. Esc
    discards the pending import at either step.
  - After saving, the screen returns to the list with the new entry selected.
- **Library `c` picker**: a "No certificate" row first, then every certificate
  with its status, followed by the origins text field. A stale assignment
  preselects "No certificate" with the notice "The assigned certificate is no
  longer in the vault." `c` does nothing on an empty library. Choosing an
  expired certificate or leaving the origins empty gives an inline error, and
  nothing is saved.
- **New-recording form**: the certificate defaults to "No certificate". The
  origins field is prefilled with the start URL's https origin. The form has
  the same inline errors as the library picker.

## Data Flow

    Import step 1: CertificatesFlow -> certificates.inspectImport(path, password)
      [password cleared from state] -> normalizeTypedPath -> read file
      -> inspector child (stdin) -> fingerprint check -> pending slot
      -> {token, suggestedLabel, preview}
    Import step 2: certificates.commitImport(token, label) -> label rules
      -> ensure key -> re-check -> encrypt (fresh IV) -> writePrivateFile
      -> slot emptied -> list, new entry selected   (Esc: discardImport(token))
    Replay: launchReplay -> regenerateScript -> unlockForUse (fail fast, no spawn)
      -> planner -> startReplay([flag, script], DEBUG='') -> stdin: hand-off line
      script: first line -> tls pre-check -> openContext(withClientCertificates(...))
    Recording: recording-certificate: debug guard -> unlock -> in-process check
      -> draft -> plan -> LaunchOptions.clientCertificate
      -> sink.save(rec + {certificate: {id, mergeOrigins(chosen, derive(rec))}})
    Library load: list recordings -> (any assigned) one vault.list() -> join rows

## File Changes

| File | Action | Description |
|---|---|---|
| `src/shared/domain/{certificate-assignment,client-certificate}.ts` | Create | Assignment type and origin helpers; `ClientCertificateHandoff`, `OPENSSL_LEGACY_PROVIDER_FLAG` |
| `src/shared/domain/recording.ts` | Modify | `readonly certificate?: CertificateAssignment` |
| `src/certificate-vault/domain/{vault-errors,vault-envelope,vault-contents,certificate-status,certificate-label,suggest-label,subject-fields,inspection-result,typed-path,certificate-summary}.ts` | Create | Failure kinds; envelope and AAD; payload; status (R12); label rules; `suggestLabel` (R6'); subject parse (GN, SN, CN, O); inspector output parse; `normalizeTypedPath` (R21, R18); summary without secrets |
| `src/certificate-vault/application/{certificate-vault,vault-store,import-certificate,pending-import}.ts`, `ports/{master-key-store,vault-file,vault-crypto,certificate-inspector,certificate-file-reader}.ts` | Create | Use cases, key cache, write chain, single pending-import slot; ports |
| `src/certificate-vault/adapters/{command-runner,macos-keychain-key-store,windows-dpapi-key-store,dpapi-scripts,linux-secret-tool-key-store,node-vault-crypto,node-vault-file,node-certificate-file-reader,child-certificate-inspector,inspector-source,node-tls-load-check}.ts` | Create | OS and Node IO |
| `src/composition/{recording-launch,library-certificate-join}.ts` | Create | Recording start (certificate refusal before any draft or browser) and the library join (one `vault.list()` per load, failure remembered 30 s). Added during apply to keep `create-app-services.ts` and `certificate-app-services.ts` under the 300-line cap |
| `src/composition/{legacy-provider-relaunch,relaunch-tui}.ts` | Create | Pure relaunch plan and exit mapping; spawn, signals, wait, notice (R13) |
| `src/composition/{certificate-vault-wiring,certificate-messages,certificate-app-services,client-certificate-launch,recording-certificate}.ts` | Create | Keystore per platform; texts; R19 wiring; unlock and expiry warning |
| `src/composition/{launch-replay,create-app-services,create-production-services,create-replay-command-services,run-tui-app}.ts`, `src/main.ts` | Modify | `ReplayLaunchDeps.certificates`; `ProductionOptions.keyStore?` for tests; relaunch notice; main only dispatches |
| `src/replay/domain/certificate-handoff.ts`, `application/replay-runner.ts`, `adapters/script-checking-spawner.ts` | Create/Modify | Hand-off line and spawn additions for assigned only; check the last argument |
| `src/script-generation/domain/certificate-prelude.ts`, `generate-script.ts` | Create/Modify | R3 |
| `src/script-library/domain/{parse-certificate-assignment,derive-certificate-origins}.ts`; `{parse-recording,recording-summary,summarize-recording}.ts`, `application/library-service.ts` | Create/Modify | Strict read; derivation; summary assignment; `assignCertificate` (R10) |
| `src/recording-capture/application/{ports/browser-launcher,recording-session}.ts`, `adapters/patchright-browser-launcher.ts` | Modify | `clientCertificate?` mapped to `clientCertificates` |
| `src/tui/domain/{reducer-handlers,reduce-certificates,certificate-picker,keymap-certificates}.ts`; `{app-state,app-action,intent,keymap,main-menu-items,app-reducer,reduce-form,app-views}.ts` | Create/Modify | Screen, modes, picker, keys, `CertificateView`, row marker |
| `src/tui/application/{intent-handlers,screen-router,certificates-flow,certificate-assign-flow,certificate-intents}.ts`; `{tui-controller,library-flow,recording-flow,ports/app-services}.ts` | Create/Modify | Flows and port additions |
| `src/tui/render/{certificate-status-label,screens/certificates-screen,screens/certificate-import-form,screens/certificate-picker-lines,screens/library-certificate-assign}.ts`; `{field-view,render-app,screens/library-screen,screens/new-recording-screen}.ts` | Create/Modify | Rendering, `isMasked`, `c` hint, row marker |
| `tests/fixtures/certificates/*`, `.gitattributes` | Create/Modify | Throwaway PKI; `*.p12 binary` (R20) |
| `package.json`, `README.md`, `SECURITY.md`, `AGENTS.md` | Modify | 0.3.0; usage, storage, relaunch, standalone assigned scripts wait for stdin; security model; feature list and `BROWSER_RECORDER_REAL_KEYSTORE_TESTS=1` (touches the real OS keystore; never set in CI) |

## Interfaces / Contracts

```ts
export interface MasterKeyStore { load(): Promise<Uint8Array | null>; save(key: Uint8Array): Promise<void>; }
export interface VaultFile { read(): Promise<string | null>; write(text: string): Promise<void>; remove(): Promise<void>; }
export interface VaultCrypto {
  newKey(): Uint8Array; newId(): string; keyIdOf(key: Uint8Array): string;
  seal(key: Uint8Array, plaintext: string, aad: string): Sealed;          // Sealed = { iv; tag; data } base64
  open(key: Uint8Array, sealed: Sealed, aad: string): string | null;      // null = tag failure
}
export interface CertificateInspector { inspect(pfxBase64: string, passphrase: string): Promise<InspectionResult>; }
export interface CertificateFileReader { read(path: string): Promise<string>; }  // base64, <= 1 MiB
export interface CommandRequest {
  command: string; args: readonly string[]; env: Readonly<Record<string, string>>; stdin?: string; timeoutMs: number;
}
export type CommandOutcome =
  | { kind: 'exited'; exitCode: number; stdout: string; stderr: string } | { kind: 'missing' } | { kind: 'timed-out' };
export interface CommandRunner { run(request: CommandRequest): Promise<CommandOutcome>; }
export interface CertificateVault {
  list(): Promise<readonly CertificateSummary[]>;            // no vault.json -> [] without the keystore
  prepareImport(r: { path: string; password: string }): Promise<PendingImport>;  // step 1
  commitImport(token: string, label: string): Promise<CertificateSummary>;      // step 2, empties the slot
  discardImport(token: string): void;
  rename(id: string, label: string): Promise<CertificateSummary>;               // any status, any time
  remove(id: string): Promise<void>;
  unlockForUse(id: string): Promise<{ summary: CertificateSummary; pfxBase64: string; passphrase: string }>;
}
export interface PendingImport {                              // no secret leaves the service
  readonly token: string; readonly suggestedLabel: string;
  readonly preview: { commonName: string; validTo: string; status: CertificateStatus; daysLeft: number };
}
// Replay port (src/replay/application/ports/client-certificate-source.ts)
export interface ClientCertificateSource {
  /** `null` = the recording has no certificate; a failure rejects with a secret-free `CertificateUseError`. */
  handoffFor(recording: Recording): Promise<{ handoff: ClientCertificateHandoff; warnings: readonly string[] } | null>;
}
export interface CertificateAssignment { readonly id: string; readonly origins: readonly string[]; }
export interface ClientCertificateHandoff {
  readonly label: string; readonly pfxBase64: string; readonly passphrase: string; readonly origins: readonly string[];
}
// AppServices additions
certificates: { list(); inspectImport({ path, password }); commitImport(token, label); discardImport(token);
                rename(id, label); remove(id); countAssigned(id): Promise<number>; validateLabel(l): string | null };
library: { assignCertificate(slug, a: CertificateAssignment | null): Promise<void>; suggestedOrigins(slug): Promise<readonly string[]> };
recording.start(request & { browser; certificate?: CertificateAssignment | null });   // optional: absent and null both mean none
// RecordingSummary gains certificateId? and certificateOrigins? (the library join needs the origins, which are not secret).
// LibraryEntryView (valid) gains: certificate?: { id; origins; label: string | null; status: 'valid'|'expiring-soon'|'expired'|'missing'|'unknown'; daysLeft: number | null }
```

## Testing Strategy

| Layer | What | Approach |
|---|---|---|
| Unit | Envelope, AAD and key id; payload; R12 at the calendar-day and `validTo == now` boundaries; label rules; `suggestLabel` (GN+SN; FNMT-like `NAME - 12345678Z`, `- NIF 12345678Z` and NIE subjects never yield the identifier; O and `Certificate` fallbacks; ` (2)` suffix within 60 characters); typed paths (quotes, POSIX escapes, `~` with `home`, Windows backslashes kept); origins normalize/parse/merge with the 32 cap/derive; strict parse and `assignCertificate` normalization (non-https writes nothing); hand-off; relaunch plan and exit mapping; inspector output | Pure tables, injected clock |
| Unit | Vault: list without a file never calls the keystore; step 1 failures (file, password, duplicate) never touch the keystore when no vault exists and leave no slot; `commitImport` creates the key once; `invalid-label` keeps the slot; commit, discard and a new prepare empty it; rename works for expired and assigned entries; last delete removes the file; tampered data and a missing key leave the file byte-identical; unknown id gives `certificate-missing` | Memory key store, memory vault file, fake inspector, real `nodeVaultCrypto` |
| Unit | Keystores: the key is absent from command, args and env and present only in stdin; absolute paths; reasons per platform. Inspector env lacks `NODE_OPTIONS`, `DEBUG` and `DEBUG_FILE` | Fake `CommandRunner` |
| Unit | TUI: the password never appears in a frame and is cleared on step 1 submit, cancel and screen change; step 2 state has no password; Esc at either step calls `discardImport`; prefilled editable label; empty state; selection after import; rename on any row; `c` picker rows, stale notice, no-op on an empty library, expired and empty-origins errors; "certificate status unknown"; usage count; hints fit 80 columns | Fake `AppServices` |
| Unit | Process counts (R7): fail-fast use spawns no replay script child; an assigned replay spawns exactly one replay child; an unassigned replay keeps the same argv and env as today; CLI mode never relaunches | Spy `ProcessSpawner` |
| Unit | Debug guard: in-process certificate recording with `DEBUG=pw:channel` gives `debug-logging-enabled` and the launcher is never called; the relaunch child env lacks `DEBUG` and `DEBUG_FILE` | Fakes |
| Integration | Command runner (stdin, timeout, ENOENT, metacharacters literal); inspector on the fixtures (modern ok, legacy ok, wrong password, garbage, legacy WITHOUT the flag gives `unsupported`; a test pins the leaf-certificate route); file modes 0600/0700 (skipped on win32); assigned script: missing line, early end, timeout give `::error` before launch; hand-off plus `abort` in one chunk aborts; unassigned script bytes match the golden | Real `node`, isolated home |
| E2E | mTLS replay with modern and legacy p12 through `launchReplay` and `runReplayCommand` against `https.createServer({requestCert, rejectUnauthorized, ca})`; fails without a certificate; args, env, `recording.json`, `script.mjs` and `vault.json` scanned for the passphrase, the pfx base64 and the CN | `ProductionOptions.keyStore` = memory; a wrapping spawner adds `NODE_EXTRA_CA_CERTS` |
| Opt-in | Real OS keystore round trip with a unique account, cleaned up | `BROWSER_RECORDER_REAL_KEYSTORE_TESTS=1` |

**Fixtures** (`tests/fixtures/certificates/`, a README with the OpenSSL 3.x
commands):

- `ca.pem`. The CA key, the CSRs and the serial file are deleted after
  generation.
- `server.p12`: CN=localhost, SAN `localhost` and `127.0.0.1`, password
  `test-server`.
- `client-modern.p12`: OpenSSL 3 defaults (AES-256, PBKDF2, SHA-256 MAC),
  password `test-modern`.
- `client-legacy.p12`: generated with `-legacy` (RC2-40, 3DES, SHA-1 MAC),
  password `test-legacy`.

The client subject is `CN=BROWSER RECORDER TEST - 00000000T`, and every
certificate is created with `-days 36500`. No plaintext PEM key is committed.

## Threat Matrix

| Boundary | Applicability | Design response | Planned RED tests |
|---|---|---|---|
| Documentation-like paths, Git selection, commit, push, PR commands | N/A: no VCS automation or classification by file name | — | — |
| Secrets in child argv/env | Applicable | Stdin only | Spy spawner and runner: passphrase, pfx and key absent from command, args and env |
| Debug logging of launch options (R1) | Applicable | The relaunch child env drops `DEBUG` and `DEBUG_FILE`; in-process recording with `DEBUG` set is refused (`debug-logging-enabled`); an assigned replay gets `DEBUG=''` and `DEBUG_FILE=''`; the inspector env drops both | Guard refusal with no launch; relaunch env; replay env; inspector env |
| `NODE_OPTIONS` in the replay child (R15) | Applicable, accepted | Kept for the replay child. Same-user risk: whoever can set it can already read the user's keystore. The inspector drops it | Inspector env lacks it |
| Command resolution | Applicable | `/usr/bin/security`; `powershell.exe` from `SystemRoot`; `process.execPath`; `secret-tool` from PATH (documented) | Adapters assert their commands |
| Shell interpretation | Applicable | `shell:false`; the `security -i` line carries only fixed tokens plus a key matching `^[A-Za-z0-9+/=]{44}$` | Metacharacters stay literal; a non-base64 key is refused |
| Child stdin protocol | Applicable | Hand-off validated; no launch on failure; abort lines kept | Invalid JSON, missing line, early end, timeout, hand-off plus abort |
| Child output parsing | Applicable | Inspector JSON validated; keystore stdout used only as the key; stderr never shown | Garbage, oversize and unknown kind give typed failures |
| Relaunch | Applicable | Guard, flag detection, signals, exit codes, in-process fallback | No loop with the guard or the flag; exit 3 propagated; SIGTERM forwarded; SIGINT ignored; spawn error runs in-process |

## Migration / Rollout

No migration is needed:

- The vault is created on the first import.
- Unassigned recordings keep byte-identical scripts and an unchanged spawn.
- Older versions ignore the field, but they drop it when they rewrite a
  recording.
- `certificates/` and the keystore entry can be deleted by hand.

The version goes to 0.3.0.

## Open Questions

- [x] **Leaf-certificate route**: resolved by the Phase 0 spike: the documented
  `TLSSocket#getCertificate()` route works (decision 6).
- [ ] **Server CA store**: Patchright checks upstream servers with Node's CA
  store. A CA that is only in the OS store fails, and the workaround is
  `NODE_EXTRA_CA_CERTS`. `--use-system-ca` is deferred.
- [ ] **Browser TLS errors**: with `clientCertificates`, the browser ignores TLS
  errors for origins that are not in the list. SECURITY.md states this.
- [ ] **Keystore exit statuses**: only the opt-in tests confirm the
  `security -i` exit status and stdin under PowerShell 5.1 `-EncodedCommand`.
  Constrained Language Mode will surface as `keystore-unavailable`.
