# MCP managed replay

## Requirements

### Requirement: Clone a recording without exposing its contents

MCP MUST create a new recording from a readable source without modifying the source. It MUST assign the clone a distinct slug and requested name, copy the source's workflow and local launch configuration, and return only identifying metadata and a step count. It MUST NOT return stored values, certificate payloads, or recording event contents.

#### Scenario: Clone a saved recording

- **GIVEN** a readable recording and an unused requested name
- **WHEN** an authorized MCP client clones it
- **THEN** the library contains a new recording with the copied workflow and launch configuration
- **AND** the source remains byte-for-byte unchanged
- **AND** the tool result contains no event or input values

### Requirement: Start a bounded managed replay

MCP MUST start a visible managed replay session with a total repeat-body budget from 1 through 15 and a validated minimum retry interval of at least 60 seconds. The session MUST default to 15 attempts and 60 seconds. Managed replay MUST reject any repeat that lacks a `retryWhen` condition or that would silently continue after exhaustion. The interval is a conservative default, not a guarantee of compliance with a portal-specific limit.

#### Scenario: Start a guarded loop

- **GIVEN** a recording with guarded repeat steps
- **WHEN** the client starts a managed replay with a valid budget and interval
- **THEN** the replay starts visibly and returns an opaque session ID
- **AND** no more than the requested number of repeat bodies run in total
- **AND** each retry body starts no sooner than the configured interval after the preceding body

#### Scenario: Reject an unguarded loop

- **GIVEN** a recording with a repeat that has no `retryWhen` condition
- **WHEN** the client starts a managed replay
- **THEN** the call fails before launching a browser

### Requirement: Retry only on an expected page state

For a repeat, the runtime MUST check its `until` condition first. If it does not hold, the runtime MUST check `retryWhen` before executing the body. If neither condition holds, the runtime MUST fail the run without executing another attempt.

#### Scenario: Stop on an expired or unexpected page

- **GIVEN** the success condition is false and the expected retry-state condition is also false
- **WHEN** the repeat evaluates the page
- **THEN** the run fails closed without executing its body again

#### Scenario: Continue on the expected no-result page

- **GIVEN** the success condition is false and the expected retry-state condition is true
- **WHEN** the repeat evaluates the page
- **THEN** the runtime waits for the configured interval and executes the next body

### Requirement: Pause a matching managed replay for human review

When a managed replay's repeat `until` condition holds, the runtime MUST pause before running later actions, report a paused state to MCP, and keep the visible browser and its profile alive. MCP MUST provide status, continue, and cancel operations by session ID. Continue MUST resume the workflow. Cancel MUST end the process and release its profile.

#### Scenario: Human handoff after a matching result

- **GIVEN** a managed replay whose repeat `until` condition detects a candidate appointment
- **WHEN** that condition holds
- **THEN** the MCP session reports paused and identifies the repeat step
- **AND** the browser stays visible for human verification and action
- **AND** no booking action is automatically submitted by the handoff itself

#### Scenario: Resume or cancel a paused session

- **GIVEN** a paused managed replay session
- **WHEN** the client continues or cancels that session
- **THEN** continue resumes the workflow, or cancel closes the browser and releases its profile

### Requirement: Release managed sessions on shutdown

The MCP server MUST cancel and await all active managed sessions when its connection or process shuts down. Completed and cancelled sessions MUST release the profile they own.

#### Scenario: MCP server shuts down while a replay is paused

- **GIVEN** a managed session is paused with a browser open
- **WHEN** the MCP server shuts down
- **THEN** the replay is cancelled and awaited
- **AND** its browser profile is released

### Requirement: Keep managed replay output secret-free

Managed session results MUST contain only fixed status fields, identifiers, step numbers, counts, and sanitized warnings. They MUST NOT contain page text, input values, passwords, certificate data, or URL queries.

#### Scenario: Query a paused session

- **GIVEN** the recording contains typed values and the page has text
- **WHEN** an authorized client reads session status
- **THEN** it receives only redacted status and progress metadata
- **AND** no typed value or page content is returned
