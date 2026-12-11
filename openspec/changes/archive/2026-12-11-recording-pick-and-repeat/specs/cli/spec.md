# Delta for cli: not-found exit code

## MODIFIED Requirements

### Requirement: Exit codes and cancellation

Exit codes MUST be 0 success, 1 replay failure, 2 usage error, 3 not found (a `pick-first` matched nothing or a `repeat` was exhausted, with the outcome set to fail), 130 cancel by SIGINT, 143 cancel by SIGTERM and, on POSIX, 129 cancel by SIGHUP. SIGINT, SIGTERM and SIGHUP MUST each kill the child, print a cancel notice to stderr and exit with their code. A technical error at a `pick-first` or `repeat` step MUST still exit 1. The help text MUST list code 3.
(Previously: no code 3; every failed replay exited 1.)

#### Scenario: Ctrl+C
- GIVEN a replay is running
- WHEN SIGINT arrives
- THEN the child is terminated and the exit code is 130

#### Scenario: SIGTERM
- GIVEN a replay is running
- WHEN SIGTERM arrives
- THEN the child is terminated, a cancel notice is printed to stderr and the exit code is 143

#### Scenario: Nothing to book
- GIVEN the cookbook recording and a `from` beyond every slot
- WHEN `browser-recorder replay book-dentist --input from=2030-01-01` runs
- THEN the failure line names the repeat step and says it was exhausted, and the exit code is 3

#### Scenario: Broken locator is not "not found"
- GIVEN a pick-first whose candidates are all unreadable dates
- WHEN the replay runs
- THEN the exit code is 1

## ADDED Requirements

### Requirement: Loop and pick lines

The step list MUST show a repeat's iteration count (`repeat 3/12`), a pick-first's chosen position (`picked 2 of 31`) and a skipped body or pick as `skipped`, and a not-found failure line MUST say which step found nothing and why (`none of the candidates matched` or `repeated 12 times and the condition never held`).

#### Scenario: Picked line
- GIVEN a pick-first that chose the third of seven scanned candidates
- WHEN its line is printed
- THEN it reads `picked 3 of 7`
