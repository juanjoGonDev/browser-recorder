## MODIFIED Requirements

### Requirement: Cancel is bounded

Cancelling a replay MUST request an abort, MUST force the child to stop with SIGTERM after the grace period and MUST escalate to a forced kill (SIGKILL on POSIX, the platform forced kill on Windows) after a second deadline, so `cancel` always resolves shortly after that deadline even when the script ignores SIGTERM.

#### Scenario: Child ignores SIGTERM
- GIVEN a child that ignores SIGTERM
- WHEN the replay is cancelled
- THEN a forced kill is sent after the deadline and `cancel` resolves
