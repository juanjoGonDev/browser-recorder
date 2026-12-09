# Automation Workflows Specification

## Purpose

Recordings that adapt to the page: conditional steps, how they are stored,
observed, replayed, reported and edited.

## Requirements

### Requirement: Conditional step model

A recording MUST be able to hold an `if` step with a condition, made of a predicate and an observation window in milliseconds from 0 to 60000, and two ordered step lists, `then` and `else`, which may hold any step including another `if`, up to 4 nested levels. Predicates MUST be one of: an element state (exists, visible, hidden, enabled, disabled); element text that contains, equals or matches a regular expression; the page URL that contains, equals or matches; the element count compared with `<`, `<=`, `=`, `>=` or `>`; a number read from the element compared the same way; a date read from the element that is before, on or before, on, on or after, after, or between reference dates; and `not`, `all` and `any` of other predicates, up to 4 levels deep and 8 predicates per group. Element predicates MUST use the recorded target model, frames included, on the `if` step's tab. Text, number and date predicates MUST read the element's text, an input's value or a named attribute. Every compared value MUST be a reference with a `kind`: `literal` for text and numbers, `absolute` (a `yyyy-MM-dd` day) or `relative` (today plus a number of days) for dates.

#### Scenario: Nested condition accepted
- GIVEN a recording whose `if` holds another `if` in its `else` steps
- WHEN it is loaded
- THEN both conditions and all their steps are read

#### Scenario: Too deep
- GIVEN five nested `if` steps
- WHEN the recording is loaded
- THEN loading fails with a message naming the step and the limit

#### Scenario: Invalid predicate
- GIVEN an `if` whose regular expression repeats a repeating group, or whose window is 70000
- WHEN the recording is loaded
- THEN loading fails with a message naming the field

### Requirement: Condition schema version

A recording whose steps hold an `if` anywhere MUST be written with `schemaVersion` 3; any other recording MUST keep `schemaVersion` 2 and be written byte-identical to what it was. Loading MUST read versions 1, 2 and 3 and MUST NOT write any file. A version this release does not know MUST be refused with a message that names the version and says to update browser-recorder.

#### Scenario: Linear recording unchanged
- GIVEN a version 2 recording without conditions
- WHEN its steps are saved unchanged
- THEN `recording.json` keeps the same bytes apart from `updatedAt`

#### Scenario: Condition makes version 3
- GIVEN a version 2 recording
- WHEN a step is wrapped into an `if` and saved
- THEN `recording.json` has `schemaVersion` 3

#### Scenario: Unknown version
- GIVEN a recording with `schemaVersion` 4
- WHEN it is loaded
- THEN it is refused with a message that names version 4

### Requirement: Bounded observation

A condition MUST be evaluated after the page's DOM content has loaded, repeatedly until it is true or its window ends, with one evaluation at or after the end; a window of 0 MUST be one immediate check. It MUST be false only when it never held. A closed page, a single-element target that matches several elements, a present element whose number or date cannot be read at the end of the window, or any page error that lasts to the end of the window MUST fail the run instead of being false. A missing element or attribute MUST read as absent, never as an error. Dates MUST be parsed with the predicate's explicit format list (`iso`, `yyyy-MM-dd`, `dd/MM/yyyy`, `MM/dd/yyyy`, `d MMMM yyyy` with Spanish or English months) and compared by calendar day; relative dates MUST use the replay machine's local date, or `BROWSER_RECORDER_TODAY` when it is set.

#### Scenario: Optional cookie banner
- GIVEN an `if` that the "Accept" button is visible, with the click on it as its `then` step
- WHEN the page shows the banner
- THEN the click runs
- AND on a page without the banner the click is skipped and the run succeeds

#### Scenario: Closed page
- GIVEN an `if` on a tab that was closed
- WHEN it is evaluated
- THEN the run fails at that step

#### Scenario: Date from a given day
- GIVEN an `if` that a `datetime` attribute is on or after today plus 2 days, with today injected
- WHEN the element shows a date 3 days ahead
- THEN the condition is true

### Requirement: Branch-safe replay

The generated script MUST run only the branch the condition selects and MUST report the other branch's steps as skipped with a `::skip <first> <last>` marker on the steps' pre-order indexes. Dialog and file-chooser expectations of skipped steps MUST never answer a dialog or a file chooser. A tab opened inside a branch MUST only be used inside it, or after the `if` when both branches open it. The time a condition spends observing MUST NOT be charged to the steps after it, and the recorded time of a skipped branch MUST NOT be waited out. Every value MUST be rendered as a literal; nothing from the recording is evaluated as code.

#### Scenario: Skipped steps are not done
- GIVEN a replay where a condition is false
- WHEN the run finishes
- THEN the then steps are reported skipped in the progress, the TUI, the CLI and the run log, never done

#### Scenario: Dialog in the untaken branch
- GIVEN a then branch that accepts a dialog and a later step that dismisses one
- WHEN the condition is false
- THEN the later dialog is dismissed

#### Scenario: Long skipped branch
- GIVEN a then branch recorded 20 s long
- WHEN the condition is false
- THEN the next step runs without waiting those 20 s

### Requirement: Conditions in every view

The editor, the replay screen, the CLI and the run log MUST list the steps of every branch in pre-order with the same numbers, and every view, the timeline included, MUST describe an `if` by its condition (check, target, operator, value and window). The timeline MAY list only top-level steps until it lists the tree. Typed values inside branches MUST be redacted from the run log like any other.

#### Scenario: Describe a condition
- GIVEN a recording with an `if` that a button is visible
- WHEN the CLI lists it
- THEN the step's kind is `if` and its target names the check and the button

### Requirement: Editing conditions

The editor MUST show the step tree in pre-order, indented by level, with the first step of a non-empty else branch marked `else`. It MUST offer: `i` wrap the selected step and its follow-ups into an `if`; `e` on an `if` edit its condition in a form adapted to the check; `o` send a step to the other branch; `x` unwrap an `if`; `d` delete, asking first for an `if` that holds steps; `m` move, entering and leaving branches one slot at a time. The form MUST edit one group of up to `MAX_GROUP_SIZE` checks joined by all or any, each with negate, check, target, read source, operator, value and the window, MUST refuse invalid values inline, and MUST refuse with a message a condition nested deeper than one group. Wrap, unwrap, `o` and moves across a branch MUST NOT change any offset. The tab-order guard MUST refuse an edit that uses, after an `if`, a tab opened in only one of its branches. Undo MUST cover every operation, and the key hints MUST fit 80 columns.

#### Scenario: Wrap and save
- GIVEN the click on "Accept" selected
- WHEN the user presses `i` and then `s`
- THEN the saved recording holds an `if` that the button is visible with the click in its then steps

#### Scenario: Delete a non-empty if
- GIVEN an `if` with two steps selected
- WHEN the user presses `d` and then `n`
- THEN nothing is deleted

#### Scenario: Tab opened in one branch
- GIVEN a click that opens tab 2 inside a then branch
- WHEN the user moves a step on tab 2 from that branch to after the `if`
- THEN the move is refused with the reason
