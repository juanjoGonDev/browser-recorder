# Delta for replay: asking for a dialog answer

## ADDED Requirements

### Requirement: Dialog ask over stdin

`::dialog <id> <json>` MUST be read as a pending dialog (`dialogType`, `message`, `defaultValue`). `answerDialog` MUST write `dialog <id> <json>` (`action` and `promptText`) to the script's stdin and clear the pending dialog; it MUST do nothing without one. The script MUST get `BROWSER_RECORDER_ASK_DIALOGS=1` only when the caller says it can ask (the TUI, and the command line with a terminal); the MCP server and every other caller MUST NOT set it, and the parent's value MUST NOT reach the script. A pending dialog MUST end with the run.

#### Scenario: Answer goes back
- GIVEN a `::dialog 1 {...}` line and the person accepting with text `x`
- WHEN the answer is sent
- THEN stdin receives one `dialog 1` line with `accept` and `x` and the pending dialog is cleared

#### Scenario: No ask flag
- GIVEN a replay started without the ask flag
- WHEN the script environment is built
- THEN it has no `BROWSER_RECORDER_ASK_DIALOGS`, even when the parent has one
