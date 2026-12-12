# Delta for tui: inputs, bindings, pick-first and repeat

## ADDED Requirements

### Requirement: Run-inputs prompt

Replaying from the Library a recording that declares inputs MUST first show a form with one row per input in declaration order: its name, type, description, value field and a hint with its default and bounds. Fields MUST be prefilled with the value used last in this TUI session, else the default written in the input grammar (`+1` for a relative date, with the resolved day beside it); a sensitive field MUST start empty and show one bullet per character. Up, Down and Tab MUST move between fields, Left and Right MUST cycle booleans and options, Enter MUST start the replay when every value resolves and otherwise move to the first invalid field with its message, and Esc MUST go back without replaying. Values MUST be remembered per recording for the TUI session only, sensitive values never, and nothing MUST be written to disk. A recording without inputs MUST replay at once as before.

#### Scenario: Prompt with defaults
- GIVEN a recording with `from` (date, default `+1`) and `people` (number, default 1)
- WHEN the user presses `p` on it in the Library
- THEN the prompt shows `+1` with the resolved day and `1`, and Enter starts the replay with them

#### Scenario: Invalid value
- GIVEN the prompt with `people` max 8
- WHEN the user types 9 and presses Enter
- THEN no replay starts and the cursor is on `people` with the bound in the message

#### Scenario: Sensitive input
- GIVEN a required sensitive input `pin`
- WHEN the prompt opens again after a replay in the same session
- THEN the `pin` field is empty and masked

### Requirement: Inputs panel

In the editor, `n` MUST open a panel listing the recording's inputs (name, type, required or default, bounds) with `a` add, `e` or Enter edit, `d` delete and Esc back to the steps. The input form MUST adapt its fields to the type: name, type, required, default, min and max, length bounds and options for strings, integer for numbers, sensitive for strings, description. Deleting or renaming an input that a step references MUST be refused with a message naming those steps. Every applied form MUST pass the library's validation before it changes the draft; a refused one MUST keep the form open with the validation message. Undo MUST revert panel changes.

#### Scenario: Add a date input
- GIVEN an editor with no inputs
- WHEN the user presses `n`, `a`, types `from`, picks `date`, sets default `+1` and applies
- THEN the panel lists `from date default +1` and the draft is unsaved

#### Scenario: Delete a used input
- GIVEN an input `from` referenced by step 4
- WHEN the user presses `d` on it
- THEN it is refused with `Input from is used by step 4.`

### Requirement: Value bindings

`b` on a fill MUST open a binding form that cycles its source between literal text, an input of a compatible type (with format and language for a date input) and a template; `b` on a goto MUST edit its URL as literal or template. Rows MUST show a bound value by its source (`← {from|dd/MM/yyyy}`). The condition form MUST accept `{name}` in a value field for an input of the matching type, and MUST offer the checks `input is true` and `some`, whose target names the candidates and whose clause fields are the candidate check.

#### Scenario: Bind a date field
- GIVEN a fill of `15/01/2027` into "Date" and an input `from`
- WHEN the user presses `b`, picks input `from` and format `dd/MM/yyyy`, applies and saves
- THEN the saved fill's value is `{ kind: 'input', name: 'from', format: 'dd/MM/yyyy' }`

### Requirement: Editing pick-first and repeat

`f` on a click or a fill MUST replace it with a `pick-first` on the same target with `nth` null, the same action, and a check that is "date on or after" the first date input when one exists, else "enabled"; offsets MUST NOT change. `e` on a `pick-first` MUST open a form for its locator (kind and text), read source, check, operator, value, formats, action, window and "if none". `l` MUST wrap the selected step and its follow-ups into a `repeat` whose `until` is "visible" on the target of the next step with a target, with 12 iterations and "fail" when exhausted; `e` on a `repeat` MUST open the condition form with its maximum iterations and "if exhausted" above the clauses; `x` MUST unwrap it; `d` on a non-empty repeat MUST ask first; `m` MUST move steps into and out of its body one slot at a time and MUST refuse a step kind a body cannot hold. Wrap, unwrap and moves MUST NOT change offsets. Rows MUST show `repeat ≤12 until …` with its body indented and `pick-first … → click`. Recordings holding these steps MUST be fully editable, and the key hints MUST fit 80 columns.

#### Scenario: Turn a slot click into pick-first
- GIVEN a click on the slot "Fri 15 Jan 10:30" and a date input `from`
- WHEN the user presses `f`
- THEN the row reads as a pick-first on the slot locator where the date is on or after `{from}`, then click

#### Scenario: Wrap next month in a repeat
- GIVEN a click on "Next month" followed by a click on a slot
- WHEN the user presses `l` on the first click
- THEN a repeat holds the "Next month" click and waits until the slot target is visible, at most 12 times

#### Scenario: Refused move into a body
- GIVEN a `page-opened` step after a repeat
- WHEN the user moves it up into the repeat's body
- THEN the move is refused with the reason
