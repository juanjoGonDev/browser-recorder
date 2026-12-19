# Replay run log

## ADDED Requirements

### Requirement: Results in the run log
The run log MUST record each settled result with status, step index, type and redacted value. Version 1 logs MUST stay readable, and failed or cancelled runs MUST keep the results settled so far, marked partial.

#### Scenario: Version
- GIVEN a log written by this release
- WHEN it is read
- THEN `RUN_LOG_VERSION` is 2 and version 1 logs still load

#### Scenario: Marker validation
- GIVEN a `::result` line that is oversized, duplicated, undeclared or of the wrong type
- WHEN the parent reads it
- THEN it is dropped with a warning and never reaches a client

#### Scenario: Cancelled run
- GIVEN a run cancelled after the first result
- WHEN the log is written
- THEN that result is present and marked partial
