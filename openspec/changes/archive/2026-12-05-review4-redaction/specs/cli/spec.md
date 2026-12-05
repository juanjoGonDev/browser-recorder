# Delta for cli

## ADDED Requirements

### Requirement: Terminal hang-up cancels the replay

On POSIX, SIGHUP (closing the terminal or a dropped SSH session) MUST be handled like SIGTERM: the replay is cancelled, its `run.json` is written, the cancel notice is printed to stderr and the exit code is 129.

#### Scenario: Terminal closed during a replay
- GIVEN `browser-recorder replay demo` is running
- WHEN the process receives SIGHUP
- THEN the replay is cancelled, `run.json` with outcome `cancelled` exists and the exit code is 129

## MODIFIED Requirements

### Requirement: Exit codes and cancellation

Exit codes MUST be 0 success, 1 replay failure, 2 usage error, 130 cancel by SIGINT, 143 cancel by SIGTERM and, on POSIX, 129 cancel by SIGHUP. SIGINT, SIGTERM and SIGHUP MUST each kill the child, print a cancel notice to stderr and exit with their code.

#### Scenario: Ctrl+C
- GIVEN a replay is running
- WHEN SIGINT arrives
- THEN the child is terminated and the exit code is 130

#### Scenario: SIGTERM
- GIVEN a replay is running
- WHEN SIGTERM arrives
- THEN the child is terminated, a cancel notice is printed to stderr and the exit code is 143
