# Delta for tui

## Requirements

### Requirement: Recording updates preserve an open dialog

An unrelated recording update MUST NOT replace the view identity of an unchanged pending dialog or reset text already typed into its prompt. A genuinely new dialog MUST initialize the prompt from its default value.

#### Scenario: Unrelated update while answering a prompt
- GIVEN a prompt dialog with text already entered
- WHEN a crash notice or timeline update arrives without changing the dialog
- THEN the entered text remains unchanged

### Requirement: Resume leaves a pending dialog open

While a JavaScript dialog is pending, the TUI MUST allow pausing and resuming without answering it. Use `p` for a non-prompt dialog and `Ctrl+P` for a prompt in either state. The prompt key MUST be distinct from accept/dismiss and from prompt text entry; resuming MUST leave the pending dialog and typed prompt text intact.

#### Scenario: Resume with a pending prompt
- GIVEN a paused recording with a pending prompt and typed answer
- WHEN the user resumes with the prompt-safe key
- THEN capture resumes while the dialog and typed answer remain open

#### Scenario: Resume with a pending non-prompt dialog
- GIVEN a paused recording with a pending alert or confirm dialog
- WHEN the user resumes
- THEN capture resumes while accept and dismiss remain available

### Requirement: Restart and crash notices stay truthful in constrained frames

The full restart confirmation MUST state that restarting keeps the same setup and discards captured events. A one-row confirmation may use concise text that still names restart and discarded events. While recording, crash guidance MUST suggest pausing and then restarting (`p`, then `r`) or stopping and saving (`s`). While paused, it MUST suggest restarting (`r`) or stopping and saving (`s`), not resuming with `p`. With a dialog pending, the crash notice MUST show the usable pause/restart key and explain that the dialog must be answered before saving. The compact one-row form MUST follow the same state-specific guidance. Confirmation and restart-failure content retain priority over the crash notice. An empty-timeline placeholder MUST yield a row when needed to keep a fitting restart-failure message visible within the frame. At 40x10, excess warning rows MUST be compacted only as needed so the full restart-failure message remains visible when it fits.

#### Scenario: One row remains for a crash notice
- GIVEN a recording with a crash notice and warnings leave one banner row
- WHEN the frame renders without a confirmation or failure banner
- THEN a compact crash notice says to pause, then restart, or save
- AND the frame does not overflow

#### Scenario: Paused crash notice uses paused actions
- GIVEN a paused recording with a crash notice and one banner row
- WHEN the compact notice renders
- THEN it suggests restart (`r`) or save (`s`)
- AND it does not say `p` pauses, because `p` resumes recording

#### Scenario: Full paused crash notice uses paused actions
- GIVEN a paused recording with enough banner rows for a full crash notice
- WHEN the notice renders
- THEN it suggests starting over or stopping and saving, and does not suggest pausing

#### Scenario: Restart failure with no room for an empty placeholder
- GIVEN an empty timeline, a restart failure, and only enough rows for the failure
- WHEN the frame renders
- THEN the failure remains visible and the body stays within the frame

#### Scenario: Four warnings and a fitting restart failure at 40x10
- GIVEN four profile/certificate warnings, an empty timeline, and a multi-line failure that fits at 40x10 when warnings are compacted
- WHEN the screen renders at 40x10
- THEN the full failure remains visible inside the frame
- AND warnings are compacted only as much as needed to make room

#### Scenario: Restart failure takes priority over crash guidance
- GIVEN a crash notice and a restart failure with enough room for both
- WHEN the frame renders
- THEN only the restart-failure guidance is shown and the hints are `r` and `x`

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

### Requirement: Restart progress survives warning volume

While restart is in progress, warnings MUST be compacted enough to keep the `Starting over…` progress banner visible. The full warning budget outside restart and the height-based budget after restart failure MUST remain unchanged.

#### Scenario: Many warnings during restart
- GIVEN a recording restart in progress with four or more warnings
- WHEN the screen is rendered in a compact frame
- THEN warning rows compact and `Starting over…` remains visible

### Requirement: Restart confirmation remains visible with warnings

When warning rows would leave no room for a restart confirmation, the TUI MUST compact only enough warning rows to preserve one confirmation row. When all warning rows and the confirmation fit, the TUI MUST retain every warning row.

#### Scenario: Four warnings and restart confirmation in a short frame
- GIVEN a paused recording with four one-row warnings and restart confirmation open
- WHEN the screen renders at 36x7
- THEN the confirmation answer remains visible within the frame
- AND warnings compact only as much as required

### Requirement: Paused restart remains reachable with a pending dialog

While paused, restart MUST use `r` for a non-prompt dialog and `Ctrl+R` for a prompt. Save and discard shortcuts are intentionally unavailable until a pending dialog is answered and README MUST document the exception. The exception does not cover a failed restart: its keys (`r` retry, `x` discard, and `s` save when the old capture was retained) stay active over a pending dialog.

### Requirement: Crash guidance fits its bounded frame

A crash notice MUST be allocated after pending-dialog rows are subtracted from the banner budget. Warning compaction MUST reserve at least one row for compact crash guidance, and the final framed screen MUST show that guidance without exceeding its height.
