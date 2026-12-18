# TUI editor event insertion

## Requirement: Insert any supported recording event

While browsing the recording editor, `a` MUST open a single-line event JSON field. Enter MUST accept any complete event kind supported by the recording format, including workflow/composite kinds, validate it through the recording loader, and insert it after the selected step at that step's tree level. An `if` or `repeat` selection is a block, so insertion after its header MUST occur after the entire block. When the draft is empty, the event MUST be inserted at the root. A nested selection MUST remain inside its existing branch.

A successful insert MUST select the new event, return to browsing, create exactly one undo entry, preserve every pre-existing offset, and raise duration to include the inserted event or its nested block. It MUST still obey the editor's page-order and branch-depth rules. The draft MUST remain in memory until the normal save action.

Invalid JSON, an invalid event, or an invalid tree edit MUST leave the composer open, preserve the draft, and show a useful inline error. Esc MUST cancel without changing the draft. The rendered field MUST redact string values under `value`, `promptText`, and `defaultValue`, including incomplete values while typing; the plain value MUST NOT appear in the terminal frame.

#### Scenario: Insert a new event
- GIVEN a recording with a selected step
- WHEN the user pastes a complete event JSON object and presses Enter
- THEN it appears after the selected step in the same branch, is selected, and can be removed with one Undo

#### Scenario: Insert a composite event
- GIVEN an `if` block is selected
- WHEN the user inserts a valid `repeat` event
- THEN it appears after the full `if` block and retains its nested body

#### Scenario: Insert into an empty recording
- GIVEN an empty recording
- WHEN the user inserts a valid event
- THEN it becomes the first root step and is selected

#### Scenario: Invalid event stays editable
- GIVEN the JSON composer is open
- WHEN the user submits malformed or loader-invalid event JSON
- THEN an inline error appears and the draft and composer remain unchanged

#### Scenario: Sensitive event text stays hidden
- GIVEN the user is composing JSON with a value-bearing field
- WHEN that field contains `hunter2`
- THEN `hunter2` appears nowhere in the rendered frame
