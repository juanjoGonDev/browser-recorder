# Proposal: edit inputs, bindings, pick-first and repeat in the TUI

## Intent

Slices 1 and 2 (`recording-inputs`, `recording-pick-and-repeat`) give
recordings typed inputs, `pick-first` and `repeat`, but only a hand-edited
`recording.json` can use them, and the TUI cannot replay a recording with a
required input. The owner records in the TUI and expects to adapt a recording
there: declare "from", bind the date field to it, turn the click on one slot
into "the first slot on or after from", and wrap "next month" in a loop. This
change adds those editor operations and the prompt that asks for inputs before
a replay.

Slice 3 of 3 of the owner's "parameters, date pickers and loops" plan; PR #23
tasks 2.1 and 2.3 (editor forms and "editable inputs/outputs").

## Scope

In:

- Run-inputs prompt: replaying a recording that declares inputs from the
  Library first shows a form with one field per input, prefilled with
  defaults, masked for sensitive inputs, validated inline; values are kept for
  the TUI session, never on disk, sensitive ones not at all.
- Inputs panel in the editor (`n`): list, add, edit, delete (refused while a
  step references the input), with a form adapted to the type and its bounds.
- Bind (`b`) a fill to an input (with format and language for dates) or a
  template, or back to literal text; bind a goto to a URL template.
- Condition form: values accept `{name}` input references; new checks
  `input is true` and `some` (any candidate matches).
- Pick-first (`f`): turn the selected click or fill into a `pick-first` on the
  same elements, then edit its locator, check, action, window and "if none"
  with `e`.
- Repeat (`l`): wrap the selected step and its follow-ups into a `repeat`;
  `e` edits its limits and `until` condition; `x` unwraps; `d` asks before
  deleting a non-empty repeat; `m` moves steps into and out of its body.
- Lift the read-only guard of slice 2; undo covers every new operation; key
  hints fit 80 columns.
- Cookbook: the same booking recipe, built in the TUI.

Out:

- Editing nested check groups deeper than one level (as in the conditions
  form), `maxCandidates` (JSON only), picking locators in a live browser
  (PR #23 task 2.3's locator picker), remembering inputs across sessions.

## Risks

- Forms grow: the pick-first form has the most fields. It reuses the
  condition form's clause fields and layout, adds four, and keeps one screen.
- Validation must not fork: the TUI checks field syntax with shared helpers,
  and every change is checked by the library's parser before it lands, so the
  editor accepts exactly what loading accepts.

## Success criteria

- The cookbook recording can be built from a plain recording in the TUI and
  replayed with a date typed in the prompt.
- A required sensitive input is asked masked and is never shown or kept.
