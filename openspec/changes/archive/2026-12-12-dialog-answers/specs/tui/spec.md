# Delta for tui: dialog answers

## ADDED Requirements

### Requirement: Replay asks for a dialog answer

While a replay waits for a dialog answer the replay screen MUST show the dialog type and text (sanitized, wrapped) and keys: `a` accept, `d` dismiss, `c` cancel for an alert, confirm or beforeunload dialog; for a prompt a text field starting at the default value with Enter to accept, Esc to dismiss and Ctrl+C to cancel the replay. The answer MUST go to the script; an update that does not change the pending dialog MUST NOT reset typed text.

#### Scenario: Confirm during a replay
- GIVEN a replay waiting for a confirm
- WHEN the owner presses `d`
- THEN the dialog is dismissed and the replay goes on

### Requirement: Editor asks for a missing dialog answer before saving

Saving a draft that holds a dialog step with no answer MUST open an answer mode on the first such step, showing its type and text: `a` accept, `d` dismiss, for a prompt a text field starting at the default value, Enter to accept and Ctrl+D to dismiss without a text. Esc MUST cancel the save and change nothing. After an answer the next unanswered dialog MUST be asked, then the draft MUST be saved. The answer MUST be one undo step.

#### Scenario: Save with an unanswered dialog
- GIVEN a draft with a dialog step whose action is null
- WHEN the owner saves and answers `a`
- THEN the step is accepted and the draft is saved

### Requirement: Dialog text in step descriptions

A dialog step MUST be described by its type and sanitized text, then its answer or `no answer`, in the timeline, the editor, the command line and the run log.

#### Scenario: Description
- GIVEN a confirm "Delete?" that was dismissed
- WHEN the step is described
- THEN it reads `confirm "Delete?" → dismiss`
