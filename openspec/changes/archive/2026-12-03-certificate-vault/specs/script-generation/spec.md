# Delta for script-generation

## ADDED Requirements

### Requirement: Script uses the handed-over certificate

When the recording has a certificate assignment, the generated script MUST include the certificate prelude (and the `node:tls` import it needs) and MUST launch the browser with a client certificate entry for each origin received from the parent at run time, using certificate data and password received in the same hand-off. The script text MUST contain no certificate id, label, CN, fingerprint, origins, password, certificate bytes or key. A recording without an assignment MUST generate a script byte-identical to the one generated before this feature, with no certificate prelude and no `node:tls` import.

#### Scenario: Assignment present
- GIVEN a recording with an assignment
- WHEN the script is generated
- THEN the script contains the certificate prelude and launch code that builds a client certificate entry per handed-over origin

#### Scenario: No identifying data in text
- GIVEN a recording assigned to a certificate with known id, label, CN, fingerprint, origins and password
- WHEN the script is generated
- THEN none of those values appears in the script text

#### Scenario: No assignment
- GIVEN a recording without an assignment
- WHEN the script is generated
- THEN the output is byte-identical to the output before this feature and does not mention `node:tls`

#### Scenario: Hand-off applied to origins
- GIVEN an assigned script run against a stub launcher with a valid hand-off naming origins `https://a.test` and `https://b.test`
- WHEN the launch options are captured
- THEN each origin has its own client certificate entry

### Requirement: Script fails fast without hand-over data

An assigned script MUST always read the hand-off from the first stdin line. It MUST emit `::error - <JSON string message>` with a secret-free message, exit non-zero and MUST NOT open a browser when the line is missing, stdin ends early, a timeout elapses, or the payload is malformed. There MUST be no environment-variable hand-off channel.

#### Scenario: Missing line
- GIVEN an assigned script and stdin that closes without a line
- WHEN run
- THEN `::error` is printed, the exit code is non-zero and no browser launched

#### Scenario: Timeout
- GIVEN an assigned script and stdin that stays open without a line
- WHEN the hand-off timeout elapses
- THEN the same fail-fast outcome occurs

#### Scenario: Malformed data
- GIVEN a first line that is not valid for the contract
- WHEN run
- THEN the same fail-fast outcome occurs and the message contains no part of the payload

#### Scenario: Environment is not a channel
- GIVEN an assigned script, a certificate-like value in the environment and no stdin line
- WHEN run
- THEN it fails fast and the environment value is not used

### Requirement: Hand-off before protocol

The hand-off MUST be consumed as the first stdin line, before any other stdin protocol line (such as `abort`) is interpreted. Scripts without an assignment MUST keep the unchanged protocol.

#### Scenario: Order
- GIVEN an assigned script, stdin carrying the hand-off then `abort`
- WHEN run against a stub launcher
- THEN the hand-off is read first and `abort` still stops the replay

#### Scenario: Unchanged without assignment
- GIVEN a script without an assignment
- WHEN `abort` arrives on stdin
- THEN behavior is identical to before this feature
