# Delta for tui

## Requirements

### Requirement: Recording updates preserve an open dialog

An unrelated recording update MUST NOT replace the view identity of an unchanged pending dialog or reset text already typed into its prompt. A genuinely new dialog MUST initialize the prompt from its default value.

#### Scenario: Unrelated update while answering a prompt
- GIVEN a prompt dialog with text already entered
- WHEN a crash notice or timeline update arrives without changing the dialog
- THEN the entered text remains unchanged

### Requirement: Restart and crash notices stay truthful in constrained frames

The full restart confirmation MUST state that restarting keeps the same setup and discards captured events. A one-row confirmation may use concise text that still names restart and discarded events. A crash notice MUST use a compact one-row form when that is the only available banner row; confirmation and restart-failure content retain priority. An empty-timeline placeholder MUST yield a row when needed to keep the restart-failure message visible within the frame.

#### Scenario: One row remains for a crash notice
- GIVEN a recording with a crash notice and warnings leave one banner row
- WHEN the frame renders without a confirmation or failure banner
- THEN a compact crash notice remains visible and the frame does not overflow

#### Scenario: Restart failure with no room for an empty placeholder
- GIVEN an empty timeline, a restart failure, and only enough rows for the failure
- WHEN the frame renders
- THEN the failure remains visible and the body stays within the frame

#### Scenario: Full restart confirmation
- GIVEN a paused recording with enough banner rows
- WHEN the restart confirmation renders
- THEN it says the restart keeps the same setup, discards captured events, and defaults to no

### Requirement: Restart clears old crash state when it begins

The old capture's crash notice MUST be cleared as the restart reset is published, even if saving the empty draft fails. A crash notice published by the replacement capture MUST remain visible when restart completion arrives.

#### Scenario: Empty save fails after a crash
- GIVEN a crashed recording whose empty restart snapshot cannot be saved
- WHEN restart fails
- THEN the failure screen does not restore the old crash notice

#### Scenario: Replacement capture crashes during restart
- GIVEN the replacement capture reports a crash before restart completion
- WHEN restart completion arrives
- THEN the replacement crash notice remains visible
