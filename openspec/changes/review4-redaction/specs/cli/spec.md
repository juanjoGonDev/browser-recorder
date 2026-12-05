# Delta for cli

## ADDED Requirements

### Requirement: Terminal hang-up cancels the replay

On POSIX, SIGHUP (closing the terminal or a dropped SSH session) MUST be handled like SIGTERM: the replay is cancelled, its `run.json` is written, the cancel notice is printed to stderr and the exit code is 129.

#### Scenario: Terminal closed during a replay
- GIVEN `browser-recorder replay demo` is running
- WHEN the process receives SIGHUP
- THEN the replay is cancelled, `run.json` with outcome `cancelled` exists and the exit code is 129
