## MODIFIED Requirements

### Requirement: Legacy provider relaunch

In TUI mode (no subcommand), before the TUI starts, the process MUST relaunch itself once as a child carrying `--openssl-legacy-provider`, with inherited stdio. The relaunch MUST be skipped when the flag is already in the process's execution arguments or in `NODE_OPTIONS`, or when the guard `BROWSER_RECORDER_LEGACY_PROVIDER=1` is set; the child MUST be started with the guard set and with `DEBUG` and `DEBUG_FILE` removed from its environment, matched case-insensitively. The parent MUST ignore SIGINT (and SIGBREAK on Windows), MUST forward SIGTERM and SIGHUP to the child, and MUST propagate the child's exit code; when the child dies from signal `n` the parent MUST exit `128+n` on POSIX and `1` on Windows. If spawning the child fails, the TUI MUST run in-process; if a certificate recording is later attempted and fails with `legacy-provider-unavailable`, a one-line notice MUST explain it. The relaunch MUST also be skipped when the Node build does not use OpenSSL 3 or later (or does not report it), because older builds reject `--openssl-legacy-provider` and need no provider. The same gate MUST apply to every other spawn that passes the flag: the certificate inspector and a certificate replay MUST NOT carry it on such a build. CLI mode (any subcommand) MUST NEVER relaunch. The relaunch is transparent: no prompt, and no argument or environment value carries a secret.

#### Scenario: Relaunch once at start
- GIVEN a TUI start with no flag in execution arguments or `NODE_OPTIONS` and no guard
- WHEN the process starts (fake spawner)
- THEN exactly one child is spawned with `--openssl-legacy-provider` and the guard set, and its environment has no `DEBUG` or `DEBUG_FILE`

#### Scenario: Skip when flag present
- GIVEN the flag is in the execution arguments, or in `NODE_OPTIONS`
- WHEN the TUI starts
- THEN no child is spawned and the TUI runs in-process

#### Scenario: Skip when guard set
- GIVEN `BROWSER_RECORDER_LEGACY_PROVIDER=1`
- WHEN the TUI starts
- THEN no child is spawned

#### Scenario: Exit code propagated
- GIVEN a relaunched child that exits with code 3
- WHEN the parent observes it
- THEN the parent exits with 3

#### Scenario: Death by signal
- GIVEN a child killed by signal 15
- WHEN the parent observes it
- THEN on POSIX the parent exits 143 and on Windows exits 1

#### Scenario: Signal handling
- GIVEN a running relaunch
- WHEN SIGINT arrives at the parent
- THEN the parent ignores it and does not forward it
- AND when SIGTERM or SIGHUP arrives it is forwarded to the child

#### Scenario: Spawn failure
- GIVEN the spawner fails
- WHEN the TUI starts
- THEN the TUI runs in-process and no error is shown at start

#### Scenario: CLI never relaunches
- GIVEN `browser-recorder replay demo`
- WHEN run
- THEN no relaunch child is spawned

#### Scenario: Old OpenSSL
- GIVEN Node reports OpenSSL `1.1.1w`
- WHEN the TUI starts, a certificate is inspected or a certificate replay spawns
- THEN no spawn carries `--openssl-legacy-provider`

#### Scenario: Lowercase debug variable
- GIVEN an environment holding `debug` and `Debug_File`
- WHEN the TUI restarts itself
- THEN the child environment holds neither
