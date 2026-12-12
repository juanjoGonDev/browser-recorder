# Proposal: recording conditions

## Intent

A recording replays the same steps every time. Real pages differ between runs:
a cookie banner shows only on the first visit, a slot is open only from a given
date, a list is sometimes empty. The owner asked for "if this appears, if it
contains… all the possibilities" in the editor. Add conditional steps: an `if`
step with a predicate observed on the page for a bounded time, and nested
`then` and `else` steps.

This is the conditions slice of the `automation-workflows` proposal (PR #23,
design "Inputs, predicates, variables and outputs" and "Compilation, timing
and progress", tasks section 3). Variables, inputs, extraction, return, REST
and MCP changes stay out; MCP `describe_recording` support for conditions
moves to the MCP pull request, which now comes after this one.

## Scope

In:

- Step model: an `if` step with a condition (predicate and observation window)
  and `then` and `else` step lists, nested to a named maximum depth.
- Predicates: element exists, visible, hidden, enabled, disabled; element text
  contains, equals or matches a bounded regular expression; URL equals,
  contains or matches; element count compared to a number; element number
  compared to a number; element date compared to a reference date (before, on
  or before, on, on or after, after, between) parsed with an explicit format
  list; AND, OR and NOT with bounded depth. Text, number and date read the
  element's text, an input's value or a named attribute.
- Value references are discriminated unions (`literal` now; date `absolute`
  and `relative`), so later work can add input references.
- Persistence: a recording with a condition is written as schemaVersion 3, a
  recording without one stays byte-identical as schemaVersion 2, and loading
  never writes.
- Generated script: recursive if/else blocks, a bounded observation that
  separates expected absence (false) from technical errors (closed page,
  ambiguous target, unreadable value), branch-safe dialog and file-chooser
  expectations, tab lifetimes across branches, and timing that never waits out
  a skipped branch.
- Progress: skipped steps are reported as skipped by explicit markers in the
  child protocol, the progress state, the TUI replay screen, the CLI and the
  run log; legacy markers keep working.
- Every consumer of steps handles the new kind: parsing, timeline, editor rows,
  run log and redaction, script generation, replay
  progress.
- Editor: indented tree, wrap a step into an `if`, edit the condition with a
  form adapted to its kind, move steps between and out of branches, send a
  step to the other branch, unwrap, delete an `if` with a confirmation, undo.
- README "Conditions" section and SECURITY.md notes on regular expressions and
  locators.

Out (follow-ups in design.md): variable equality and input references,
wrapping a range in one key, editing nested groups deeper than one level in
the form, persisted step IDs that survive edits, recording an alternate branch
from a replayed prefix, loops, assertions.

## Risks

- Regular expressions from a hand-edited file could backtrack badly: patterns
  are length-bounded, repeated repeating groups are refused and the observed
  text is truncated.
- A condition that waits for absence costs its whole window on every run: the
  window is explicit per condition, bounded, and shown in the editor.

## Stack integration follow-up

The generated-condition assertion now inherits the safe string serializer from
PR #22. Keep comparison operators as data: source escapes `<` and `>` as
Unicode escapes, while JavaScript literal parsing preserves their values. Do
not weaken escaping to retain raw operator text. Finite numbers used by a
condition must also remain data: quote their serialized form with the shared
string serializer, then convert it with `Number` in the generated script.
