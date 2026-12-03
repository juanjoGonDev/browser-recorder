# Automation workflows

## ADDED Requirements

### Requirement: Versioned editable workflow
The system MUST store validated stable-ID steps and preserve legacy recording provenance. It MUST migrate schema versions 1 and 2 in memory and MUST NOT edit generated source as the authoritative workflow.

#### Scenario: Legacy recording
- GIVEN a v2 recording
- WHEN loaded and replayed without edits
- THEN its linear behavior and timing are preserved and its source is not rewritten merely by loading

#### Scenario: Invalid edit
- GIVEN a draft with an unknown step type or invalid reference
- WHEN saved
- THEN validation reports the error and the prior saved revision remains intact

### Requirement: Typed data and conditions
The system MUST support typed inputs, variables, extraction, explicit return, assertions and nested if/else. Conditions MUST distinguish expected absence from technical errors and enforce bounded observation.

#### Scenario: Optional cookie modal
- GIVEN a workflow with a visible-element predicate
- WHEN the modal appears within its observation window
- THEN only the true branch runs
- AND when it does not appear and the page is healthy THEN only the false branch runs

#### Scenario: Browser error
- GIVEN a predicate evaluating a closed page
- WHEN evaluated
- THEN the run fails rather than reporting false

### Requirement: Branch-safe replay
The system MUST track executed steps by stable ID, mark untaken branches skipped, and register dialog/file handlers only for the selected path before triggering actions.

#### Scenario: Nested branch
- GIVEN a branch containing a dialog and a tab open
- WHEN the other branch executes
- THEN its skipped steps are not marked done and their handlers and page references do not leak into the selected path
