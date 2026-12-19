# Delta for certificate-vault

## MODIFIED Requirements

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
