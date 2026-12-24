# TUI

## ADDED Requirements

### Requirement: Authoring results
The editor MUST offer typed forms to add and edit `assert` and `extract` steps (name, target locator typed by hand, source, transforms, required, window; the type follows the transforms), validated through the loader with inline errors. Results MUST be labelled in the step tree and listed in the recording summary, and edits MUST use the existing history, undo and Save.

#### Scenario: Add a price extraction
- GIVEN a recording open in the editor
- WHEN the user adds an extract with a money transform and saves
- THEN the saved recording holds the step as version 4

#### Scenario: Saved untouched
- GIVEN any result step the loader accepts
- WHEN its form is opened and saved without a change
- THEN the step is unchanged

#### Scenario: Invalid form
- GIVEN a duplicate result name
- WHEN the user confirms
- THEN an inline error shows and the draft is unchanged

### Requirement: Try a result
The editor MUST offer a preview of one result step in an isolated session that shows its status and redacted value and never touches a real profile. The editor MUST say before running that the earlier steps run again with their side effects, and Esc or quitting MUST cancel the preview and remove its browser and files.

#### Scenario: Preview
- GIVEN an extract step selected
- WHEN the user chooses preview
- THEN status and masked value are shown and no profile is modified
