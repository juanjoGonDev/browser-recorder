# TUI editor extension

## ADDED Requirements

### Requirement: Guided and advanced editing
The library MUST offer an editor with typed forms, nested branch navigation, add/edit/delete/move/duplicate/disable, undo/redo, validation, explicit save/discard and source preview. Advanced editing MUST use validated JSON; standalone JavaScript export MUST be separate from the generated artifact.

#### Scenario: Save a new extraction
- GIVEN a recording opened in the editor
- WHEN the user adds a typed extraction and saves a valid draft
- THEN the definition and regenerated script reflect that extraction

#### Scenario: Cancel editing
- GIVEN unsaved edits
- WHEN the user discards the draft
- THEN the persisted workflow is unchanged

#### Scenario: Invalid external JSON
- GIVEN an invalid JSON edit
- WHEN the external editor closes
- THEN the TUI reports validation errors and retains the previous valid draft
