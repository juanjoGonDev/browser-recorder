# Certificate Vault Specification

## Purpose

Keep client certificates (`.p12` / `.pfx`, for example FNMT) encrypted on the local machine so recordings that need one can present it automatically, without a plaintext password or key ever being stored.

## Requirements

### Requirement: Import with verification

Importing MUST be two steps. Step 1 (inspect) takes a file path and the certificate password, verifies the file and returns an opaque pending-import token, a suggested label and a secret-free preview (the subject common name (CN), the expiry date, the status and the days left); the secrets stay inside the vault service and nothing is stored. All inspection failures (`wrong-password`, `not-a-certificate`, `unsupported`, `file-missing`, `file-denied`, `file-too-large`, `duplicate`) MUST be reported in step 1, before any label is asked. Because step 1 checks for a duplicate by decrypting an existing vault, it can also fail with `key-missing`, `vault-unreadable` or `keystore-unavailable` when that vault or its key cannot be used; with no vault file it never asks the keystore. A pending token that is discarded, unknown or replaced by a new step 1 is a no-op for `discardImport` and an error for step 2. Output of the inspector that is not valid (garbage, an unknown kind, a timeout) is reported as `not-a-certificate`. Step 2 (save) takes the inspected certificate and a label, validates the label, encrypts and stores. Inspection MUST run in a short-lived child process started with the OpenSSL legacy provider enabled; the file contents and the password MUST reach it on stdin only, and its environment MUST NOT carry `NODE_OPTIONS`, `DEBUG` or `DEBUG_FILE`. The child MUST pass `--openssl-legacy-provider` only when Node reports OpenSSL 3 or later; on older builds it is omitted because it would exit with `bad option`. A failed or cancelled import MUST leave the vault unchanged. The password MUST NOT be kept longer than the import needs.

#### Scenario: Successful import
- GIVEN a valid certificate file and its password
- WHEN imported with label "FNMT personal"
- THEN the vault lists "FNMT personal" with its CN, expiry date and fingerprint

#### Scenario: Legacy encryption accepted
- GIVEN a certificate file protected with legacy algorithms (RC2 or 3DES)
- WHEN imported with the right password
- THEN the import succeeds

#### Scenario: Inspection failure before label
- GIVEN a path that does not exist
- WHEN step 1 runs
- THEN the failure is `file-missing` and no label was requested or validated

#### Scenario: Step 1 stores nothing
- GIVEN a valid file and password
- WHEN step 1 completes
- THEN the vault is unchanged and the result carries a suggested label

#### Scenario: Save with edited label
- GIVEN an inspected certificate and the label "Work cert"
- WHEN step 2 saves
- THEN the vault lists "Work cert"

#### Scenario: Save with invalid label keeps inspection
- GIVEN an inspected certificate and an empty label
- WHEN step 2 saves
- THEN the failure is `invalid-label`, nothing is stored and the same inspection can be saved again with a valid label without re-reading the file

#### Scenario: Inspector environment
- GIVEN a parent environment with `NODE_OPTIONS`, `DEBUG` and `DEBUG_FILE` set
- WHEN the inspector child is spawned (fake spawner)
- THEN its environment contains none of the three and its argv contains no secret

#### Scenario: Old OpenSSL
- GIVEN Node reports OpenSSL `1.1.1w`
- WHEN a certificate is inspected
- THEN the child is spawned without `--openssl-legacy-provider`

### Requirement: Label rules

A label MUST be required, 1 to 60 printable characters after trimming, and unique among stored certificates compared case-insensitively. An empty or whitespace-only label, a label outside that length, or a collision MUST fail with `invalid-label`. Labels are validated in the save step (and on rename), never in the inspection step.

#### Scenario: Label collision
- GIVEN a stored certificate labelled "FNMT"
- WHEN another import uses label "fnmt"
- THEN the failure is `invalid-label` and the vault is unchanged

#### Scenario: Length bounds
- GIVEN a 60-character label and a 61-character label
- WHEN each is validated
- THEN the first is accepted and the second is `invalid-label`

#### Scenario: Non-printable characters
- GIVEN a label containing a control character
- WHEN validated
- THEN the failure is `invalid-label`

### Requirement: Suggested label

Inspection MUST suggest a label, in this order: the subject givenName and surname joined by a space when both exist; otherwise the CN with a trailing ` - <identifier>` removed, where the identifier is a NIF/DNI-like token; otherwise the organization (O); otherwise `Certificate`. The NIF/DNI MUST NEVER appear in the suggested label. When the suggestion collides case-insensitively with an existing label, a suffix ` (2)`, ` (3)`, and so on MUST be appended until it is unique. The suggestion MUST be truncated so it satisfies the label rules.

#### Scenario: Given name and surname
- GIVEN a subject with givenName `ANA` and surname `GARCIA LOPEZ`
- WHEN the label is suggested
- THEN it is `ANA GARCIA LOPEZ`

#### Scenario: CN with identifier
- GIVEN no givenName and CN `GARCIA LOPEZ ANA - 12345678Z`
- WHEN the label is suggested
- THEN it is `GARCIA LOPEZ ANA` and contains no identifier

#### Scenario: Organization fallback
- GIVEN no givenName, surname or CN, and O `ACME`
- WHEN suggested
- THEN it is `ACME`

#### Scenario: Last resort
- GIVEN none of the above
- WHEN suggested
- THEN it is `Certificate`

#### Scenario: Identifier never leaks
- GIVEN givenName and surname present and a CN holding `12345678Z`
- WHEN suggested
- THEN the result does not contain `12345678Z`

#### Scenario: Collision suffix
- GIVEN labels `ANA GARCIA LOPEZ` and `ana garcia lopez (2)` already stored
- WHEN the same suggestion is computed
- THEN it is `ANA GARCIA LOPEZ (3)`

### Requirement: Path input normalization

The import path MUST accept what a terminal pastes when a file is dragged in from the file manager: surrounding single or double quotes MUST be removed, backslash-escaped characters MUST be unescaped on POSIX, and a leading `~` MUST be expanded using an injected home directory. Normalization MUST be pure.

#### Scenario: Quoted path
- GIVEN `'/Users/me/My Certs/id.p12'` and `"C:\certs\id.pfx"`
- WHEN normalized
- THEN the surrounding quotes are removed

#### Scenario: Escaped spaces on POSIX
- GIVEN `/Users/me/My\ Certs/id.p12`
- WHEN normalized on POSIX
- THEN the result is `/Users/me/My Certs/id.p12`

#### Scenario: Tilde
- GIVEN `~/certs/id.p12` and home `/home/me`
- WHEN normalized
- THEN the result is `/home/me/certs/id.p12`

#### Scenario: Plain path unchanged
- GIVEN `/tmp/id.p12`
- WHEN normalized
- THEN it is unchanged

### Requirement: Typed import failures

Every failed import MUST return exactly one failure from this closed set: `wrong-password`, `not-a-certificate`, `unsupported`, `file-missing`, `file-denied`, `file-too-large` (file larger than 1 MiB), `duplicate` (carrying the existing label), `invalid-label`, `keystore-unavailable` (carrying a reason), `key-missing`, `vault-unreadable`. Each MUST map to a distinct, human-readable message containing no password, no file contents and no key material. Only `file-missing` and `file-denied` messages MAY name the path the user typed, and they show it with the home folder as `~`. `wrong-password` MUST be reported only when the file is a recognizable certificate container and the password does not open it.

#### Scenario: Wrong password
- GIVEN a valid certificate file and an incorrect password
- WHEN imported
- THEN the failure is `wrong-password`, the message says so, and nothing is stored

#### Scenario: Not a certificate
- GIVEN a text file renamed to `.p12`
- WHEN imported
- THEN the failure is `not-a-certificate`

#### Scenario: Unsupported container
- GIVEN a container the inspector recognizes but cannot read
- WHEN imported
- THEN the failure is `unsupported`

#### Scenario: Missing and denied files
- GIVEN a path that does not exist, and a path the process may not read
- WHEN each is imported
- THEN the failures are `file-missing` and `file-denied` and each message names the path the user typed, with a leading home folder shown as `~`

#### Scenario: Too large
- GIVEN a file of 1 MiB plus one byte
- WHEN imported
- THEN the failure is `file-too-large` and the file contents were not sent to the inspector

#### Scenario: Messages are distinct and secret-free
- GIVEN each of the eleven failure kinds
- WHEN its message is built with a known password and key present in the inputs
- THEN the eleven messages differ from one another and none contains the password or key, and none except `file-missing` and `file-denied` contains the source path

### Requirement: Duplicate refused

Importing a certificate whose SHA-256 fingerprint already exists in the vault MUST fail with `duplicate`, and the message MUST name the existing entry's label. Nothing MUST be stored or changed.

#### Scenario: Same certificate twice
- GIVEN "FNMT personal" is stored
- WHEN the same certificate file is imported again under label "Copy"
- THEN the failure is `duplicate`, the message names "FNMT personal", and the vault still holds one entry

#### Scenario: Same certificate, different container
- GIVEN two files that hold the same certificate
- WHEN the second is imported
- THEN it is refused as `duplicate` because fingerprints match

### Requirement: Key custody in the OS keystore

The vault encryption key MUST be a random 32-byte master key generated on first import and held by the operating system keystore (macOS keychain, Windows DPAPI for the current user, Linux Secret Service). Key material MUST reach keystore tools only on stdin or through the platform's protected storage, never as a command-line argument. When no usable keystore exists, import MUST fail with `keystore-unavailable` and MUST NOT fall back to storing the key in plaintext anywhere. The failure reason MUST be platform specific (macOS: unlock failed or denied; Windows: DPAPI protect or unprotect failed; Linux: no Secret Service). Keystore helper processes (such as `security`, `secret-tool`, PowerShell) are allowed.

#### Scenario: First import creates the key
- GIVEN an empty vault and a working fake keystore
- WHEN a certificate is imported
- THEN exactly one master key of 32 bytes was written to the keystore

#### Scenario: Key reused
- GIVEN a master key already in the keystore
- WHEN a second certificate is imported
- THEN the same key is used and no new key is created

#### Scenario: No keystore
- GIVEN a keystore that reports itself unavailable
- WHEN an import is attempted
- THEN the failure is `keystore-unavailable`, no vault file exists, and no key is written to disk

#### Scenario: Reason per platform
- GIVEN the keystore adapters for macOS, Windows and Linux with a fake runner reporting failure
- WHEN each reason is rendered
- THEN the macOS text names unlock or denial, the Windows text names DPAPI, the Linux text names the missing Secret Service

#### Scenario: Key never in argv
- GIVEN a recording command runner used by the keystore adapter
- WHEN a key is stored and read
- THEN no recorded command line contains the key bytes in any encoding

### Requirement: Encrypted storage at rest

The vault MUST be one file, `<appDataRoot>/certificates/vault.json`, holding all certificate files and their metadata (label, CN, expiry, fingerprint) encrypted with AES-256-GCM using a fresh random IV for every write. No file in the vault directory MAY contain the password, the CN, the label, the fingerprint or any certificate bytes in plaintext. A vault that fails authentication or decryption MUST fail with `vault-unreadable`, MUST NOT be partially used and MUST be left untouched. If the master key is no longer in the keystore, the vault MUST fail with `key-missing` and the file MUST be left untouched. Writes MUST be crash-safe (temporary file then rename). Messages MAY name the vault folder path to guide recovery.

#### Scenario: Nothing secret in plaintext
- GIVEN a certificate with a known CN, label, fingerprint and password was imported
- WHEN every file under `certificates/` is read as raw bytes
- THEN none of those values appears in any file

#### Scenario: Fresh IV per write
- GIVEN the same content is written twice (for example a rename and rename back)
- WHEN the two ciphertexts are compared
- THEN they differ

#### Scenario: Tampered vault
- GIVEN `vault.json` with one byte changed
- WHEN the vault is read
- THEN the result is `vault-unreadable`, no entry is returned and the file bytes are unchanged

#### Scenario: Master key lost
- GIVEN a stored vault and a keystore that no longer holds the key
- WHEN the vault is read
- THEN the result is `key-missing` and the file bytes are unchanged

### Requirement: List with validity status

The vault MUST list every certificate with label, CN, expiry date and a status computed from an injected clock. A certificate is `expired` when its expiry instant is at or before now. Otherwise `daysLeft` is the whole number of UTC calendar days from today's UTC date to the expiry's UTC date; the status is `expiring-soon` when `daysLeft` is 30 or less and `valid` otherwise.

#### Scenario: Valid
- GIVEN today is 2026-12-03 and expiry is 2027-03-01
- WHEN listed
- THEN the status is `valid`

#### Scenario: Expiring soon boundary
- GIVEN today is 2026-12-03 and expiry is 2027-01-02 (30 calendar days away)
- WHEN listed
- THEN the status is `expiring-soon`
- AND given expiry 2027-01-03 (31 days away) THEN the status is `valid`

#### Scenario: Expiry instant equals now
- GIVEN an expiry instant equal to the clock's now
- WHEN listed
- THEN the status is `expired`

#### Scenario: Expired
- GIVEN expiry is before now
- WHEN listed
- THEN the status is `expired`

#### Scenario: Empty vault needs no keystore
- GIVEN no `vault.json`
- WHEN listed with a keystore that fails on any call
- THEN the result is an empty list, not an error

### Requirement: Rename

The vault MUST allow changing a certificate's label under the label rules at any time, for every status (`valid`, `expiring-soon`, `expired`) and whether or not recordings use the certificate. Identity, fingerprint and recording assignments (which reference the certificate id) MUST be unaffected, and recordings MUST NOT be touched. The vault file MUST be rewritten with a fresh IV. An unknown id MUST fail with `certificate-missing` without writing.

#### Scenario: Rename applied
- GIVEN "FNMT" assigned to two recordings
- WHEN renamed to "FNMT personal"
- THEN the list shows the new label and both recordings still use the certificate

#### Scenario: Rename an expired certificate
- GIVEN an expired certificate used by a recording
- WHEN renamed
- THEN the rename succeeds and the recording file is unchanged

#### Scenario: Rename an unused certificate
- GIVEN a certificate used by no recording
- WHEN renamed
- THEN the rename succeeds

#### Scenario: Rename collision
- GIVEN labels "A" and "B"
- WHEN "B" is renamed to "a"
- THEN it fails with `invalid-label` and both labels are unchanged

#### Scenario: Unknown id
- GIVEN no certificate `ghost`
- WHEN renamed
- THEN it fails with `certificate-missing` and nothing is written

### Requirement: Delete

The vault MUST allow deleting a certificate by rewriting `vault.json` with a fresh IV. Deleting the last entry MUST remove `vault.json`. Recording assignments that reference the certificate MUST be kept. An unknown id MUST fail with `certificate-missing` without writing.

#### Scenario: Delete removes the entry
- GIVEN two stored certificates
- WHEN one is deleted
- THEN it is absent from the list and the other remains

#### Scenario: Last delete removes the file
- GIVEN one stored certificate
- WHEN it is deleted
- THEN `vault.json` no longer exists and listing needs no keystore access

#### Scenario: Assignments survive deletion
- GIVEN a certificate assigned to a recording
- WHEN the certificate is deleted
- THEN the recording still carries the assignment and is not modified

#### Scenario: Unknown id
- GIVEN no certificate `ghost`
- WHEN deleted
- THEN it fails with `certificate-missing` and nothing is written

### Requirement: Out of scope

The vault MUST NOT detect, list or import certificates installed in the operating system's stores (macOS Keychain, Windows certificate store, NSS). Reason: macOS `security export` cannot export a single identity and would export all of them. Certificates enter the vault only by importing a `.p12`/`.pfx` file.

#### Scenario: Files only
- GIVEN the import flow
- WHEN its sources are inspected
- THEN the only input is a file path and no OS store is queried

### Requirement: Secrets never leave the vault boundary

The password, decrypted certificate bytes and master key MUST NOT appear in any argv, log line, error message, progress output, `recording.json`, `script.mjs` or any file outside `certificates/`. Messages MUST NOT contain the certificate's source file path, except `file-missing` and `file-denied`; recovery messages MAY name the vault folder. Secrets MUST be passed to child processes through stdin only.

#### Scenario: Import leaves no trace
- GIVEN an import with a known password using a fake process runner and a scratch app-data folder
- WHEN the import completes or fails
- THEN no recorded argv, captured output or file outside `certificates/` contains the password

#### Scenario: Failure messages
- GIVEN any typed failure
- WHEN its message is rendered
- THEN it does not contain the password

### Requirement: Reset while the app runs

The store MUST reuse its in-memory master key for a write only while a vault
file exists. When no vault file exists, a write MUST take the key from the
keystore, and create and persist a new one only if the keystore holds none, so
that a vault written after a reset is readable after a restart. The store MUST
NOT create a second key while a vault file still exists.

#### Scenario: Folder and key deleted, then import again without a restart
- GIVEN a vault was read in this session, then its folder and key were deleted
- WHEN a certificate is imported again in the same session
- THEN a new key is stored and a new store over the same files reads that certificate

#### Scenario: Only the vault file deleted
- GIVEN the keystore entry survives the reset
- WHEN a certificate is imported again
- THEN the existing key is reused and no second key is created

### Requirement: Inspector environment names are matched in any letter case

The variables the inspector child MUST NOT receive (`NODE_OPTIONS`, `DEBUG`, `DEBUG_FILE`) MUST be dropped whatever their letter case, because Windows treats `node_options` and `NODE_OPTIONS` as the same variable.

#### Scenario: Lowercase variable
- GIVEN a parent environment holding `node_options`, `Debug` and `PATH`
- WHEN the inspector child starts
- THEN its environment holds `PATH` and neither of the other two
