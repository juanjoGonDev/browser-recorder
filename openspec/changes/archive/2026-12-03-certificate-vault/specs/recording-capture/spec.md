# Delta for recording-capture

## ADDED Requirements

### Requirement: Optional certificate during recording

A recording session MAY be started with a certificate and a list of https origins. When given, the browser MUST present that certificate for requests to those origins only, and MUST NOT present it to other origins. When absent, behavior MUST be identical to a session without this feature. The certificate secrets MUST be obtained from the vault at launch time in memory and MUST NOT be written to the recording, to logs or to any file.

#### Scenario: Certificate applied to origins
- GIVEN a session started with certificate `c1` and origins `https://a.test`
- WHEN the browser launch options are built
- THEN they include the client certificate entry for `https://a.test` and no entry for other origins

#### Scenario: No certificate
- GIVEN a session without a certificate
- WHEN the launch options are built
- THEN they contain no client certificate entry and equal the options produced before this feature

#### Scenario: Several origins
- GIVEN origins `https://a.test` and `https://b.test`
- WHEN the launch options are built
- THEN each origin has its own entry

#### Scenario: Secrets not persisted
- GIVEN a completed recording made with a certificate
- WHEN every file written for the recording is read
- THEN none contains the password or certificate bytes

### Requirement: Certificate preconditions at start

Before launching, the system MUST check that the chosen certificate exists in the vault, the vault and key are usable, the legacy provider is available and the certificate is not expired. A failure MUST abort the start before any browser opens and MUST return a typed, secret-free error naming the certificate label when known: `certificate-missing`, `certificate-expired`, `vault-unreadable`, `key-missing`, `keystore-unavailable`, `legacy-provider-unavailable` or `debug-logging-enabled`.

#### Scenario: Expired blocks recording
- GIVEN an expired certificate
- WHEN a recording is started with it
- THEN the start fails with `certificate-expired`, naming the label, and no browser is launched

#### Scenario: Missing
- GIVEN a certificate id that is not in the vault
- WHEN a recording is started
- THEN the start fails with `certificate-missing` and no browser is launched

#### Scenario: Expiring soon allowed
- GIVEN a certificate expiring in 10 days
- WHEN a recording is started
- THEN the recording starts normally

#### Scenario: Vault unreadable
- GIVEN a vault that fails authentication
- WHEN a recording is started
- THEN the start fails with `vault-unreadable`, the message MAY name the vault folder, and no browser is launched

#### Scenario: Key missing
- GIVEN a keystore without the master key
- WHEN a recording is started
- THEN the start fails with `key-missing` and no browser is launched

#### Scenario: Legacy provider unavailable
- GIVEN the process lacks the legacy provider
- WHEN a recording with a certificate is started
- THEN the start fails with `legacy-provider-unavailable` and no browser is launched

#### Scenario: Debug logging refused
- GIVEN the recording would run in-process (relaunch skipped by guard or flag, or relaunch spawn failed) and `DEBUG` is non-empty
- WHEN a recording with a certificate is started
- THEN the start fails with `debug-logging-enabled` and a secret-free message, and no browser is launched
- AND given `DEBUG` is empty THEN the start proceeds

### Requirement: Recorded assignment on save

When a recording made with a certificate is saved, the recording MUST carry the assignment: the certificate id and the origins entered by the user merged with the origins derived from the recorded events, de-duplicated, with user entries first, capped at 32.

#### Scenario: Merge
- GIVEN user origins `https://a.test` and recorded navigations to `https://b.test`
- WHEN saved
- THEN the assignment origins are `https://a.test`, `https://b.test`

#### Scenario: No certificate
- GIVEN a session without a certificate
- WHEN saved
- THEN the recording has no assignment field
