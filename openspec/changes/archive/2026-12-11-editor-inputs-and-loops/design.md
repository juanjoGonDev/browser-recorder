# Design: edit inputs, bindings, pick-first and repeat in the TUI

## Context

The editor (PR #29) is a draft with undo, browse, move and edit modes, a
confirm-discard prompt, `saveSteps` with a revision check, and, with the
conditions slice, a step tree with `i` wrap, `o` other branch, `x` unwrap,
`d` delete with confirmation, cross-branch moves and a condition form (one
group of up to four clauses, Up/Down/Tab fields, Left/Right cycles, Ctrl+N
adds and Ctrl+R removes a clause, Enter applies, Esc cancels). Slice 1 added
inputs and bindings, slice 2 `pick-first`, `some` and `repeat`, and a
read-only guard for the editor. This change adds the forms and operations.

## Draft

`StepDraft` gains `inputs: readonly InputDeclaration[]`. `isDirty` compares
the inputs array by reference too; undo snapshots hold it, so one undo reverts
one panel change. `saveSteps(opened, { events, durationMs, inputs })` replaces
the spread that kept inputs untouched; `LibraryService.saveSteps` validates the
whole recording as before.

## Validation: one source of truth

The reducer stays pure and synchronous. Field syntax (numbers, the date
grammar `yyyy-MM-dd`, `today`, `+N`, `-N`, template placeholders, `{name}`)
is checked inline with the shared helpers from slice 1 (`calendar-day.ts`,
`text-template.ts`). Applying a form is an intent: `editor-flow` builds the
candidate draft, calls the new port `AppServices.library.check(recording)`
(composition runs `parseRecording` and returns the field path and message, or
`null`), and dispatches either the change or the message. The editor therefore
accepts exactly what loading accepts, without copying rules into the TUI.

## Screens and modes

| Mode | Entered by | Keys |
| --- | --- | --- |
| `run-inputs` screen | Library `p`/Enter on a recording with inputs | ↑↓/Tab field, type, ←→ cycle, Enter run, Esc back |
| editor `inputs` | `n` | ↑↓, `a` add, `e`/Enter edit, `d` delete, Esc steps |
| editor `input-form` | `a`/`e` in the panel | ↑↓/Tab field, type, ←→ cycle, Space toggle, Enter apply, Esc cancel |
| editor `bind-form` | `b` on fill or goto | same as a form |
| editor `pick-form` | `e` on pick-first | condition-form keys plus locator fields |
| editor `repeat-form` | `e` on repeat | condition-form keys plus two header fields |

Browse gains `n`, `b`, `f` and `l`; `x`, `d`, `m` and `e` learn `repeat` and
`pick-first`. The browse hint bar keeps `↑↓ e p m d u s esc` and shows the new
keys only on rows where they apply, so it fits 80 columns.

### Run-inputs prompt

`RunInputsScreen { slug, rows, focus, error }`. Each row keeps the typed text;
`resolveInputs` (shared) runs on Enter over the whole form, so the issues and
their order are the CLI's. Session memory is a map `slug → values` in the app
state, without sensitive inputs; it dies with the process. The replay path
passes the resolved values to `AppServices.replay(slug, timing, inputs)`,
which composition hands to `launchReplay` (slice 1 already resolves there; the
prompt only supplies values).

### Defaults of the new operations

- `f`: the target keeps its locator, frames and description with `nth` set to
  null, because the point is "any of these"; the check defaults to "date on or
  after `{first date input}`" read from the element text with formats `iso`,
  `dd/MM/yyyy` and `d MMMM yyyy`, which covers the common calendars, else
  "enabled". The user usually edits the locator next (`e`), since a recorded
  locator often names one slot (`role=button name="Fri 15 Jan 10:30"`); the
  form's locator kind and text make it generic (`css button.slot`).
- `l`: the `until` target is the next step's target after the selection,
  because in a recording of "next month, next month, click slot" the thing
  the loop waits for is what the person clicked after paging. Window 5000 ms
  (the contract's default), 12 iterations, fail when exhausted.
- Moves treat a repeat body like a branch: one slot at a time, never deeper
  than the shared depth, refusing `page-opened`, `page-closed`, `dialog` and
  `set-input-files` (a shared `canRepeat(kind)` in `step-kinds.ts`, used by the
  parser too).

## Rendering

Rows come from `describe-step`: `repeat ≤12 until visible "slot"`,
`pick-first "slot buttons" where date ≥ {from} → click`,
`fill "Date" ← {from|dd/MM/yyyy}`. Forms share the condition form's layout
(label column, value column, error line). The panel shows one input per row:
`from  date  default +1  min today`. Everything recorded or typed is
sanitized; sensitive values show bullets.

## Security

- The prompt never writes values to disk or logs; sensitive values are not
  remembered and are masked while typed.
- Applied forms go through the same parser as loading; no TUI-only rule can
  let an invalid or unsafe recording be saved.

## File forecast

About 62 changed paths against `feat/recording-pick-and-repeat`: 30 source,
25 tests, 7 docs after archiving. The list is in tasks.md.

## PR #23 tasks advanced (none completed in full)

- "- [ ] Add draft editor state, forms and actions:
  add/edit/delete/move/duplicate/disable, undo/redo, validate/save/discard."
  (forms for inputs, bindings, pick-first and repeat; validate before apply)
- "- [ ] Add locator picker, scoped test-step session and editable
  inputs/outputs; test side-effect warnings and rollback on invalid edits."
  (editable inputs; locator editing by form; rollback of invalid edits)

## Follow-ups

- Live locator picking in an isolated browser (PR #23 task 2.3).
- Nested check groups in forms; `maxCandidates` in the pick form.
- Remember non-sensitive inputs across sessions, per recording, on request.
- Redo, duplicate and disable (from the editor's own follow-ups).
