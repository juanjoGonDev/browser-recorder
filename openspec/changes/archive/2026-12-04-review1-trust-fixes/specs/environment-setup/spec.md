# Delta for environment-setup

## MODIFIED Requirements

### Requirement: Cross-OS portability

Executable resolution and spawns MUST work on macOS, Windows and Linux, using Node `^22.19.0 || >=24.5.0` and failing clearly otherwise. The supported range MUST be the same in the version check, `engines.node` and the user-facing documentation (README, CONTRIBUTING and the bug report template), because `tls.setDefaultCACertificates` and `tls.getCACertificates` exist only from 22.19.0 and from 24.5.0; 23.x and 24.0 to 24.4 lack them and MUST be refused.
(Previously: Node >= 22.19.0, which admitted 23.x and 24.0 to 24.4.)

#### Scenario: Node 23 refused
- GIVEN Node 23.11.1
- WHEN the app starts
- THEN it exits with a message naming both floors, `22.19.0` and `24.5.0`

#### Scenario: Node 24.4 refused
- GIVEN Node 24.4.1
- WHEN the app starts
- THEN it exits with a message naming both floors

#### Scenario: Node 24.5 accepted
- GIVEN Node 24.5.0
- WHEN the app starts
- THEN the version check passes

#### Scenario: Range agrees everywhere
- GIVEN the version check, `engines.node`, README, CONTRIBUTING and the bug template
- WHEN each is read
- THEN all state the same range: `^22.19.0 || >=24.5.0` in configuration, and 22.19 or 24.5 in prose
