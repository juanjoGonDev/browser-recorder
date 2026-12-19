# Delta for replay

## MODIFIED Requirements

### Requirement: Spawn contract with a certificate

When the recording has a certificate assignment, the replay MUST spawn the script child with `--openssl-legacy-provider` as a Node option before the script path and MUST hand the certificate data, password, assigned origins and `extraCaCertificates` (an array of PEM strings, always present, possibly empty) to the child as the first stdin line, before any protocol line. The hand-off stays at version 1. Secrets MUST NOT appear in argv or in the child's environment. Without an assignment the spawn MUST be unchanged in both argv and environment: no extra option, no hand-off.
(Previously: the hand-off carried only certificate data, password and origins.)

#### Scenario: With assignment
- GIVEN a recording assigned to a valid certificate and a fake spawner
- WHEN replay starts
- THEN the spawn arguments include `--openssl-legacy-provider` before the script path, the first stdin line is the hand-off, and no argument or environment value contains the password or certificate bytes

#### Scenario: Hand-off carries the list
- GIVEN a recording assigned to a certificate and completion that accepted one intermediate
- WHEN replay starts
- THEN the hand-off line has `extraCaCertificates` with exactly that intermediate as PEM and version 1

#### Scenario: Empty list still present
- GIVEN a recording assigned to a certificate and completion that accepted nothing
- WHEN replay starts
- THEN the hand-off line has `extraCaCertificates` equal to `[]`

#### Scenario: Without assignment
- GIVEN a recording without an assignment
- WHEN replay starts
- THEN the spawn arguments and environment equal those produced before this feature and stdin receives only the protocol

#### Scenario: Abort still works
- GIVEN a running replay with a certificate
- WHEN the user cancels
- THEN `abort` is sent after the hand-off and the child terminates

## ADDED Requirements

### Requirement: Chain completion before spawn

For a recording with a certificate assignment, the replay MUST run the server trust completion for the assigned origins after the certificate is resolved and before the child is spawned, in both the TUI and the CLI paths, and MUST put the result in the hand-off. The completion MUST NOT run when the certificate fail-fast checks fail, and its failure or timeout MUST NOT prevent the spawn. The completion MUST add at most 10 s to the start of the replay and MUST print nothing.

#### Scenario: Order
- GIVEN a recording assigned to a valid certificate and a fake spawner and completion port
- WHEN replay starts
- THEN the completion is called after certificate resolution and before the spawn

#### Scenario: Fail-fast skips completion
- GIVEN a recording assigned to an expired certificate
- WHEN replayed
- THEN the result is failed with `certificate-expired`, the completion port is never called and no child is spawned

#### Scenario: Completion failure does not block
- GIVEN a completion port that rejects
- WHEN replay starts
- THEN the child is spawned with `extraCaCertificates` equal to `[]`

#### Scenario: Both entry points
- GIVEN the same assigned recording replayed once from the TUI path and once from the CLI path
- WHEN each replay starts
- THEN both call the completion with the same origins and hand off the same list

#### Scenario: Missing intermediate fixed end to end
- GIVEN a TLS server that requires a client certificate, omits its intermediate and serves it through AIA on a local port, and a recording assigned to it
- WHEN replayed headless
- THEN the server accepts the client certificate, because the chain check passed; with the completion stubbed to nothing the server accepts no certificate (Patchright answers a failed chain check with a 503 page, so the replay itself still ends as succeeded)
