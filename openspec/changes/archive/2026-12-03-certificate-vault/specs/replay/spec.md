# Delta for replay

## ADDED Requirements

### Requirement: Spawn contract with a certificate

When the recording has a certificate assignment, the replay MUST spawn the script child with `--openssl-legacy-provider` as a Node option before the script path and MUST hand the certificate data, password and assigned origins to the child as the first stdin line, before any protocol line. Secrets MUST NOT appear in argv or in the child's environment. Without an assignment the spawn MUST be unchanged in both argv and environment: no extra option, no hand-off.

#### Scenario: With assignment
- GIVEN a recording assigned to a valid certificate and a fake spawner
- WHEN replay starts
- THEN the spawn arguments include `--openssl-legacy-provider` before the script path, the first stdin line is the hand-off, and no argument or environment value contains the password or certificate bytes

#### Scenario: Without assignment
- GIVEN a recording without an assignment
- WHEN replay starts
- THEN the spawn arguments and environment equal those produced before this feature and stdin receives only the protocol

#### Scenario: Abort still works
- GIVEN a running replay with a certificate
- WHEN the user cancels
- THEN `abort` is sent after the hand-off and the child terminates

### Requirement: Certificate fail-fast before spawn

Before spawning, the replay MUST resolve the assigned certificate and MUST fail without spawning the replay script child when the certificate is missing from the vault, expired, or when the vault, key or keystore is unusable. The failure MUST be one of `certificate-missing`, `certificate-expired`, `vault-unreadable`, `key-missing`, `keystore-unavailable`, carry the certificate label when known and contain no secret. A certificate expiring within 30 days MUST NOT block replay. Keystore helper processes are allowed during resolution.

#### Scenario: Missing after deletion
- GIVEN a recording assigned to a certificate that was deleted
- WHEN replayed
- THEN the result is failed with `certificate-missing`, telling the user to assign another certificate, and no replay script child is spawned

#### Scenario: Expired
- GIVEN an expired certificate
- WHEN replayed
- THEN the result is failed with `certificate-expired` naming the label and no replay script child is spawned

#### Scenario: Vault unreadable
- GIVEN a vault that fails authentication
- WHEN replayed
- THEN the result is failed with `vault-unreadable`, the message MAY name the vault folder, and no replay script child is spawned

#### Scenario: Key missing
- GIVEN a keystore without the master key
- WHEN replayed
- THEN the result is failed with `key-missing`

#### Scenario: Keystore down
- GIVEN a keystore that reports itself unavailable
- WHEN replayed
- THEN the result is failed with `keystore-unavailable`

#### Scenario: Legacy provider unavailable
- GIVEN the legacy provider cannot be enabled for the child
- WHEN replayed
- THEN the replay never loads the certificate in its own process; the child's pre-check fails fast before any browser exists with the legacy-provider-unavailable text naming the label, and the replay fails with exit 1

#### Scenario: Expiring soon proceeds
- GIVEN a certificate expiring in 10 days
- WHEN replayed
- THEN the replay script child is spawned normally

#### Scenario: Recovery after reassign
- GIVEN a replay failed with `certificate-missing`
- WHEN the recording is assigned another valid certificate and replayed
- THEN the replay script child is spawned

### Requirement: Certificate rejection by the server

When the script reports a TLS client-certificate failure through `::error`, the replay MUST surface it as an ordinary failed step with the script's secret-free message, and the recording MUST NOT be modified.

#### Scenario: Server rejects
- GIVEN a script that emits `::error 2 "client certificate rejected"`
- WHEN replayed
- THEN the result is failed at step 2 with that message and `recording.json` is unchanged
