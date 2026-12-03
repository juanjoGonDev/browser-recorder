# Delta for recording-capture

## ADDED Requirements

### Requirement: Server trust completion for certificate recordings

When a recording session starts with a certificate, the composition MUST run the server trust completion for the session's origins after the certificate preconditions pass and before the browser launches, and MUST apply the resulting default CA list in-process (the default and system stores plus the accepted intermediates) for the duration of the recording. When the recording ends, whether it saved, was discarded, failed to launch or was interrupted, the previous default CA list MUST be restored exactly once. A failed or empty completion MUST NOT prevent the recording from starting and MUST print nothing. A session without a certificate MUST NOT probe, MUST NOT change the CA list, and its launch options MUST equal those produced before this feature. This requirement does not change the saved recording: no completion data is written to `recording.json` or to any other file.

#### Scenario: Applied before launch
- GIVEN a session with certificate `c1` for `https://a.test`, completion accepting one intermediate and a stub launcher
- WHEN the recording starts
- THEN the default CA list holds the default, system and that intermediate before the launcher is called

#### Scenario: Precondition failure skips completion
- GIVEN a session with an expired certificate
- WHEN the recording starts
- THEN the start fails with `certificate-expired`, the completion port is never called and the CA list is unchanged

#### Scenario: Restored when the recording ends
- GIVEN a session with a certificate that applied the extended list
- WHEN the recording is stopped and saved
- THEN the previous default CA list is restored

#### Scenario: Restored on interruption
- GIVEN a certificate recording whose browser is closed by the user
- WHEN the recording is saved
- THEN the previous default CA list is restored

#### Scenario: Restored on discard
- GIVEN a certificate recording that applied the extended list
- WHEN the user discards it
- THEN the previous default CA list is restored

#### Scenario: Restored when launch fails
- GIVEN a certificate recording whose launcher throws
- WHEN the failure is reported
- THEN the previous default CA list is restored

#### Scenario: Completion failure does not block
- GIVEN a completion port that rejects
- WHEN the recording starts
- THEN the browser is launched and the start does not fail

#### Scenario: No certificate
- GIVEN a session without a certificate
- WHEN the recording starts
- THEN the completion port is never called, the CA list is unchanged and the launch options equal those before this feature

#### Scenario: Nothing persisted
- GIVEN a completed recording made with a certificate whose completion accepted an intermediate
- WHEN every file written for the recording is read
- THEN none contains the intermediate's PEM and `recording.json` is otherwise unchanged
