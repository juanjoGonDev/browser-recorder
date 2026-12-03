# MCP server

## ADDED Requirements

### Requirement: Approved workflow tools
The MCP server MUST expose discover, describe, run, status, cancel and validate tools through stdio using shared services and the published allowlist. It MUST reserve stdout for protocol messages and expose typed input and structured result schemas.

#### Scenario: Discover and execute
- GIVEN a connected MCP client
- WHEN it lists approved workflows and invokes one with valid input
- THEN it receives the common result envelope with no secret values

#### Scenario: Business false
- GIVEN a workflow succeeds with available false
- WHEN invoked as a tool
- THEN the result is successful rather than a protocol error

#### Scenario: Arbitrary code
- GIVEN a tool call attempting to execute custom JavaScript or an unpublished workflow
- WHEN validated
- THEN execution is refused

### Requirement: Optional future transport and editing
Remote MCP transport and create/update tools MUST NOT be enabled until authentication, authorization, schema validation and revision controls have dedicated tests.

#### Scenario: Default setup
- GIVEN the initial MCP server
- WHEN connected over stdio
- THEN no remote listener or editing tool is enabled by default
