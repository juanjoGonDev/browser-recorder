# Delta for environment-setup

## MODIFIED Requirements

### Requirement: Cross-OS portability

Executable resolution and spawns MUST work on macOS, Windows and Linux, using Node >= 22.19.0 and failing clearly otherwise. The minimum MUST be the same in `MINIMUM_NODE`, `engines.node` (`>=22.19.0`) and the user-facing documentation (README, CONTRIBUTING and the bug report template), because `tls.setDefaultCACertificates` and `tls.getCACertificates` require it.
(Previously: Node >= 22.13.)

#### Scenario: Old Node
- GIVEN Node 20
- WHEN the app starts
- THEN it exits with a message stating the required minimum version

#### Scenario: Node 22.18 refused
- GIVEN Node 22.18.0
- WHEN the app starts
- THEN it exits with a message stating the required minimum version `22.19.0`

#### Scenario: Node 22.19 accepted
- GIVEN Node 22.19.0
- WHEN the app starts
- THEN the version check passes

#### Scenario: Minimum agrees everywhere
- GIVEN `MINIMUM_NODE`, `engines.node`, README, CONTRIBUTING and the bug template
- WHEN each is read
- THEN all state the same 22.19 minimum: `22.19.0` in code and configuration, `22.19` or `22.19.0` in prose

#### Scenario: Windows spawn
- GIVEN the platform is win32
- WHEN the install command is built
- THEN it resolves the CLI via a `node` invocation, not a shell-dependent `.cmd` shim
