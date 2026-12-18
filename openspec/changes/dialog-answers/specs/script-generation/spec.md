# Delta for script-generation: dialogs by page and ordinal

## ADDED Requirements

### Requirement: Dialogs are answered by ordinal

The generated script MUST register a dialog handler on every page, with the page's dialog steps as `{ index, ordinal, action, promptText }` entries. A page MUST count the dialogs it receives; the number of a dialog is that count, moved up once for each entry of a skipped step whose ordinal is not above it. A dialog MUST be answered only by the entry with its number, and only when that entry's `action` is `accept` or `dismiss`; it MUST never take the answer of another entry. A dialog without such an entry is unanswered: with `BROWSER_RECORDER_ASK_DIALOGS=1` the script MUST print `::dialog <id> <json>` (`dialogType`, `message`, `defaultValue`) and wait for the stdin line `dialog <id> <json>` (`action`, `promptText`), one ask at a time, and answer the dialog with it; without the variable the script MUST dismiss the dialog and fail the run with a message naming the type, the text, the page and the number. Every text MUST be rendered as a literal.

#### Scenario: Gap in the ordinals
- GIVEN entries with ordinals 2 and 3 and a page that opens three dialogs
- WHEN the first opens
- THEN it is unanswered and the second and third take their own entries

#### Scenario: Untaken branch
- GIVEN an entry with ordinal 1 in a skipped branch and one with ordinal 2 in the taken branch
- WHEN the page opens its first dialog
- THEN the entry with ordinal 2 answers it

#### Scenario: Cannot ask
- GIVEN an unanswered dialog and no `BROWSER_RECORDER_ASK_DIALOGS`
- WHEN it opens
- THEN the run fails with an error that names the dialog and nothing waits
