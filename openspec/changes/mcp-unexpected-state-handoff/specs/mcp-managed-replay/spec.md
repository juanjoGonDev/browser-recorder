# Managed replay human handoff

## Requirement: Pause on an unexpected managed replay state

A managed repeat MUST check `until` and `retryWhen` before running its body. If `until` is false and `retryWhen` is true, the repeat MAY run another bounded body after the configured minimum interval. If both conditions are false, a managed replay MUST pause at the repeat step for human review, keep its visible browser and temporary profile alive, and MUST NOT run another retry body. The MCP client MUST be able to inspect redacted status and explicitly continue or cancel. This pause does not classify the page or claim that an appointment is available.

An ordinary non-managed replay MUST keep its existing fail-closed behavior when both conditions are false. A repeat without `retryWhen` remains invalid for managed replay.

MCP recording-edit validation MUST accept `retryWhen` as an optional field on a repeat step and validate its condition before saving. It MUST preserve the field when regenerating the recording script.

#### Scenario: Unexpected managed page pauses
- GIVEN a managed repeat whose success and expected retry-state conditions are both false
- WHEN the repeat checks the current page
- THEN the browser stays open and the managed session reports paused at that repeat step
- AND no retry body runs

#### Scenario: Expected no-result page retries
- GIVEN a managed repeat whose success condition is false and expected retry-state condition is true
- WHEN the repeat checks the current page
- THEN it waits for the configured interval and runs a bounded retry body

#### Scenario: Ordinary replay still fails closed
- GIVEN an ordinary replay whose success and expected retry-state conditions are both false
- WHEN the repeat checks the current page
- THEN it fails without running the retry body

#### Scenario: An edited repeat guard validates and persists
- GIVEN an edited repeat with a valid `retryWhen` condition
- WHEN MCP validates and saves the recording
- THEN validation accepts the guard
- AND the saved repeat retains the guard for managed replay
