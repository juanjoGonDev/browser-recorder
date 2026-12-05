## MODIFIED Requirements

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
