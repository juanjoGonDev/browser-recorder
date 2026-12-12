# Delta for mcp-server: dialog steps

## ADDED Requirements

### Requirement: Dialog steps over MCP

`get_recording` and the step schemas MUST expose `ordinal` and `defaultValue` of a `dialog` step and allow `action: null`; `update_recording` MUST require them, require `ordinal` to be a whole number from 1 and refuse unknown keys. An MCP replay MUST NOT be allowed to ask for an answer: a dialog with no recorded answer MUST end the replay with an error that names the dialog and never wait.

#### Scenario: Unanswered dialog over MCP
- GIVEN a recording with a dialog step whose action is null
- WHEN a client replays it
- THEN the run fails with the dialog named and the tool returns
