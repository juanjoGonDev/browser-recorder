# MCP server

## ADDED Requirements

### Requirement: Results over MCP
`replay_recording` and `get_last_run` MUST return the result envelope fields, and their output schemas MUST declare them. `describe_recording` MUST list result names, kinds and types without compared literals. A false assertion, a missing or not-found result MUST be a successful call.

#### Scenario: Extracted price
- GIVEN a granted client and a recording with a price extraction
- WHEN `replay_recording` runs it
- THEN the call succeeds with `output.price` as amount and currency and no typed value anywhere

#### Scenario: Describe
- GIVEN a recording with results
- WHEN `describe_recording` is called
- THEN it lists each name, kind and type and no literal

### Requirement: Editing results
`validate_recording` and `update_recording` MUST accept `assert` and `extract` steps under the existing `edit` permission, strict validation and revision check, and `get_editing_guide` MUST document both with examples.

#### Scenario: Add an extraction
- GIVEN an edit-granted client and a valid `extract` step
- WHEN `update_recording` is called with the current revision
- THEN the step is saved and `undo_last_change` removes it

#### Scenario: Invalid result step
- GIVEN a duplicate result name
- WHEN validated
- THEN the call is a tool error naming the step and writes nothing
