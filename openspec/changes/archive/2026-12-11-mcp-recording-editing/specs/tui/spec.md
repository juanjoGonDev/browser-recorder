# Delta for tui: recording changes

## ADDED Requirements

### Requirement: Recording changes view

On the MCP screen, `h` MUST open the Changes view: the history entries of every recording, newest first, each with its time, client, recording, tool (`update`, `undo`, `restore`) and the number of changed steps, at most 200 entries. Enter MUST show the entry's note and diff lines, cut to the screen with the number of lines left out; `r` MUST ask y/n and then restore the version before that entry, saying that the current version stays in the history; Esc MUST go back to the list and then to the MCP screen. Every text MUST be sanitized and rows MUST fit 80 columns. A restore that fails (the lock times out, the entry is damaged) MUST show the reason and change nothing. When the editor has the restored recording open, its next save MUST be refused as changed on disk.

#### Scenario: See who changed what
- GIVEN `claude-code` updated `book-dentist` five minutes ago
- WHEN the owner opens the Changes view
- THEN the first row shows the time, `claude-code`, `book-dentist`, `update` and the number of changed steps

#### Scenario: Restore asks first
- GIVEN an entry selected in the Changes view
- WHEN the owner presses `r` and then `n`
- THEN nothing changes
- AND pressing `r` then `y` restores the version before that entry and adds a `restore` entry

#### Scenario: No changes yet
- GIVEN no recording was ever changed over MCP
- WHEN the Changes view opens
- THEN it says so
