# Delta for script-generation

## ADDED Requirements

### Requirement: Prelude sets the CA list before launch

When the recording has a certificate assignment, the generated prelude MUST, after validating the hand-off and before launching the browser, call `tls.setDefaultCACertificates` with the de-duplicated union of `tls.getCACertificates('default')`, `tls.getCACertificates('system')` and the `extraCaCertificates` received in the hand-off. The union MUST be applied even when `extraCaCertificates` is empty. A failure to read or set the list (a malformed PEM block, a throwing call, or a Node.js without these functions) MUST print nothing and leave Node's current list in place; a failure to read only the system list counts as an empty system list, and the script goes on to launch. The script text MUST NOT contain any PEM certificate or other trust data: the list comes only from the hand-off at run time. A recording without an assignment MUST generate a script byte-identical to the one generated before this feature.

#### Scenario: Union applied before launch
- GIVEN an assigned script run against a stub launcher and a stub `node:tls` with a hand-off whose `extraCaCertificates` holds one PEM
- WHEN the script runs
- THEN `setDefaultCACertificates` is called once with the default, system and extra certificates, each once, and it is called before the launcher

#### Scenario: Empty extras
- GIVEN a hand-off with `extraCaCertificates` equal to `[]`
- WHEN the script runs
- THEN `setDefaultCACertificates` is still called with the default and system certificates

#### Scenario: Duplicates removed
- GIVEN an extra PEM that equals one already in the system store
- WHEN the script runs
- THEN it appears once in the list passed to `setDefaultCACertificates`

#### Scenario: Trust failure is silent
- GIVEN a hand-off whose `extraCaCertificates` holds a malformed `BEGIN CERTIFICATE` block, and separately a stub `node:tls` whose `getCACertificates` throws
- WHEN each script runs
- THEN nothing is printed, Node's default list is unchanged and the certificate entries are still returned for the launch

#### Scenario: No trust data in text
- GIVEN an assigned recording
- WHEN the script is generated
- THEN the text contains `setDefaultCACertificates` and no `BEGIN CERTIFICATE` block

#### Scenario: No assignment unchanged
- GIVEN a recording without an assignment
- WHEN the script is generated
- THEN the output is byte-identical to the output before this feature and does not mention `setDefaultCACertificates`

### Requirement: Hand-off validates the CA list

The assigned script MUST treat a hand-off whose `extraCaCertificates` is missing, is not an array or holds a non-string item as malformed: it MUST emit `::error - <JSON string message>` with a secret-free message, exit non-zero and MUST NOT open a browser, as for any other malformed payload.

#### Scenario: Missing field
- GIVEN a hand-off line with no `extraCaCertificates`
- WHEN the script runs
- THEN `::error` is printed, the exit code is non-zero and no browser launched

#### Scenario: Wrong type
- GIVEN a hand-off whose `extraCaCertificates` is a string, and another whose array holds a number
- WHEN each is run
- THEN each fails fast and the message contains no part of the payload
