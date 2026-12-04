# Delta for environment-setup

## ADDED Requirements

### Requirement: Chromium detection

On startup the system MUST detect installed Chromium-based browsers and check that the bundled Patchright Chromium executable exists.
(Previously: only the Playwright Chromium executable was checked)

#### Scenario: Present
- GIVEN the bundled executable path exists
- WHEN startup runs
- THEN no install is attempted

#### Scenario: Missing
- GIVEN the bundled executable path does not exist
- WHEN startup runs
- THEN the user is told Chromium is missing before install begins

#### Scenario: System browser only
- GIVEN Brave is installed and bundled Chromium is missing
- WHEN startup runs
- THEN Brave is listed as selectable and the bundled install is still offered

### Requirement: Automatic install

When bundled Chromium is missing, the system MUST run `patchright install chromium`, stream its output to the TUI, and re-check afterwards.
(Previously: ran the Playwright CLI install)

#### Scenario: Success
- GIVEN Chromium is missing
- WHEN the install exits 0 and the executable now exists
- THEN the app proceeds to the library

#### Scenario: Failure
- GIVEN the install exits non-zero or the executable is still absent
- WHEN reported
- THEN an error shows the exit code and the exact pinned `npm exec -y --package=patchright@1.63.0 -- patchright install chromium` retry command, and recording with bundled Chromium is disabled

#### Scenario: Offline
- GIVEN no network
- WHEN install fails
- THEN the failure is shown without a crash and the library stays usable; recording and replay stay disabled unless another browser is installed

### Requirement: Linux system dependencies

On Linux, when the browser fails to launch for missing libraries, the system MUST print the exact `sudo npm exec -y --package=patchright@1.63.0 -- patchright install-deps chromium` command and the exact pinned npm command to install the browser with system dependencies, and MUST NOT run them or escalate privileges.
(Previously: `playwright install-deps`)

#### Scenario: Missing libs
- GIVEN a launch error naming missing shared libraries on Linux
- WHEN handled
- THEN the guidance includes both exact pinned npm exec commands and nothing is executed
### Requirement: Cross-OS portability

Executable resolution and spawns MUST work on macOS, Windows and Linux, using Node `^22.19.0 || >=24.5.0` and failing clearly otherwise. The supported range MUST be the same in the version check, `engines.node` and the user-facing documentation (README, CONTRIBUTING and the bug report template), because `tls.setDefaultCACertificates` and `tls.getCACertificates` exist only from 22.19.0 and from 24.5.0; 23.x and 24.0 to 24.4 lack them and MUST be refused.
(Previously: Node >= 22.19.0, which admitted 23.x and 24.0 to 24.4.)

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

#### Scenario: Windows spawn
- GIVEN the platform is win32
- WHEN the install command is built
- THEN it resolves the CLI via a `node` invocation, not a shell-dependent `.cmd` shim
