# Delta for tui

## MODIFIED Requirements

### Requirement: Library screen

The TUI MUST list recordings, navigable by arrow keys, with actions: new, replay, edit, rename, delete, quit, and show key hints.
(Previously: the actions were new, replay, rename, delete and quit)

#### Scenario: Navigate
- GIVEN 3 recordings, selection on the first
- WHEN Down is pressed twice then Up once
- THEN the second is selected; selection does not wrap out of bounds

#### Scenario: Empty library
- GIVEN no recordings
- WHEN the screen renders
- THEN an empty-state message with the "new" hint is shown

## ADDED Requirements

### Requirement: Recording editor screen

Pressing `e` on a readable recording in the Library MUST open an editor screen on a draft of its steps. An unreadable entry MUST NOT open the editor. Each step row MUST show its 1-based number, its kind, its tab, its offset from the session start, its navigation effect and a terminal-safe summary. When the frame is narrow, the offset column MUST give way first and the tab column second; the selected row MUST always be shown. A line under the list MUST describe the selected step: number, tab, offset, the pause before it and its navigation effect in words. The value of a sensitive fill MUST NOT be rendered, neither in a row nor in an edit field. A draft with no steps MUST say so and MUST offer `u` only when there is a change to undo.

#### Scenario: Open from the Library
- GIVEN the Library with a readable recording selected
- WHEN the user presses `e`
- THEN the editor shows every step of that recording and the title names it

#### Scenario: Password masked
- GIVEN a recording with a sensitive fill whose value is `hunter2`
- WHEN the editor renders at any size
- THEN `hunter2` appears nowhere in the frame

#### Scenario: Narrow frame
- GIVEN the editor at 40x10
- WHEN it renders
- THEN the selected row and the key hints are shown and no line is wider than the frame

#### Scenario: Opened without steps
- GIVEN a recording with no steps
- WHEN the editor opens it
- THEN it says there are no steps and does not offer undo

### Requirement: Navigation effect of each step

The navigation column MUST name, for each step: `loads` for a `goto`, `reloads` for a `reload`, `back` and `forward` for history steps, `new tab` for an opened page, or `no opener` in a warning style for a tab an action opens when no earlier step can open it (see "Editor keeps tabs in order"), `closes tab` for a closed page, `navigates` for an acting step whose navigation a later `wait-for-url` waits for, and `after #N` for a `wait-for-url`, where N is the latest earlier step on the same tab that arms a navigation wait in the generated script. A `wait-for-url` with no such step MUST be shown as `no trigger` in a warning style. Other steps show nothing.

#### Scenario: Click then wait
- GIVEN step 2 clicks a link on tab 1 and step 3 is a `wait-for-url` on tab 1
- WHEN the editor renders
- THEN step 2 shows `navigates` and step 3 shows `after #2`

#### Scenario: Passive steps do not trigger
- GIVEN a click, a hover and then a `wait-for-url` on the same tab
- WHEN the editor renders
- THEN the `wait-for-url` shows `after` the click, not the hover

#### Scenario: Reload is visible
- GIVEN a `reload` step
- WHEN the editor renders
- THEN its navigation column shows `reloads`

### Requirement: Editor operations

The editor MUST change only its in-memory draft until the user saves. It MUST offer: `d` delete the selected step; `m` then Up and Down to move the selected step, Enter, Esc or `m` to drop it; `e` edit the text of a fill or the URL of a `goto` or `wait-for-url`; `p` edit the pause before the step in seconds; `u` undo the last change. A whole move, from `m` to the drop, MUST be one change for undo. Undo MUST keep at least the last 100 changes. A URL MUST be an http or https URL. A pause MUST be a number of seconds from 0 to 3600 with at most three decimals, written with `.` or `,`. A sensitive fill MUST start its edit field empty, MUST show it masked and MUST refuse an empty value. An invalid edit MUST keep the field open with an inline error and MUST leave the draft unchanged. Pressing `e` on a step without text or URL MUST say that only its pause can be edited.

#### Scenario: Delete and undo
- GIVEN a draft with steps A, B, C and B selected
- WHEN the user presses `d` and then `u`
- THEN the draft is A, C after `d` and A, B, C after `u`

#### Scenario: Move as one change
- GIVEN steps A, B, C with C selected
- WHEN the user presses `m`, Up twice, Enter, then `u`
- THEN the draft was C, A, B after Enter and is A, B, C after `u`

#### Scenario: Invalid URL
- GIVEN a `goto` step in its edit field
- WHEN the user enters `ftp://example.com` and presses Enter
- THEN an inline error is shown, the field stays open and the draft keeps the old URL

#### Scenario: Step without a value
- GIVEN a click selected
- WHEN the user presses `e`
- THEN an inline message says only its pause can be edited

#### Scenario: Password edit
- GIVEN a sensitive fill selected
- WHEN the user presses `e`
- THEN the field is empty and masked, and Enter on an empty field is refused

### Requirement: Editor timing rules

The pause before a step MUST be its offset minus the previous step's offset, or its offset for the first step, and never less than 0. Deleting a step MUST keep the offset of every other step, so the next step's pause grows by the deleted pause, and MUST keep the duration. Moving a step one place MUST swap it with its neighbour so that each of the two keeps its own pause; every other step MUST keep its offset and the duration MUST stay. Editing the pause of a step MUST shift that step and every later step by the difference and the duration by the same amount, never below the last offset. Editing text or a URL MUST NOT change any offset. Offsets the draft gets from these operations MUST be non-decreasing when the opened offsets were.

#### Scenario: Delete keeps offsets
- GIVEN offsets 0, 1000, 3000 and duration 4000
- WHEN the step at 1000 is deleted
- THEN the offsets are 0, 3000 and the duration is 4000

#### Scenario: Move keeps pauses
- GIVEN offsets 1000, 1500, 4000 (pauses 1000, 500, 2500)
- WHEN the third step moves up one place
- THEN the offsets are 1000, 3500, 4000 and the moved step keeps its pause of 2500

#### Scenario: Pause shifts what follows
- GIVEN offsets 0, 1000, 3000 and duration 4000
- WHEN the pause of the second step is set to 2.5 s
- THEN the offsets are 0, 2500, 4500 and the duration is 5500

### Requirement: Editor keeps tabs in order

An operation MUST be refused, with an inline error naming the step and tab, when it would make a step run on a tab before the step that opens it, on a tab no step opens, or after the step that closes it, or when a tab an action opens, which the script waits for as the next new tab, would have no acting step before it on its opener tab, unless the opened draft already had such a problem. Follow-up and passive steps are skipped when looking for that acting step, and a `goto`, `reload`, history step or tab step cannot open a tab. The first tab exists before any step and needs no opening step.

#### Scenario: Step above the tab that it uses
- GIVEN step 3 opens tab 2 and step 4 clicks on tab 2
- WHEN the user moves step 4 above step 3
- THEN the move is refused and the draft is unchanged

#### Scenario: Deleting a used tab
- GIVEN step 3 opens tab 2 and step 4 clicks on tab 2
- WHEN the user deletes step 3
- THEN the delete is refused and the draft is unchanged

#### Scenario: Popup without its click
- GIVEN step 1 loads a page, step 2 clicks on tab 1, step 3 is the tab that click opens and step 4 reloads that tab
- WHEN the user moves step 3 above step 2, or deletes step 2
- THEN the operation is refused and the draft is unchanged

### Requirement: Editor save and discard

`s` MUST save the draft through the library service and keep the editor open with a `Saved.` notice; a failed save MUST keep the draft and show the reason inline. With no changes, `s` MUST write nothing and say so. Esc with unsaved changes MUST ask `Discard unsaved changes? [y/N]`; only `y` returns to the Library without writing. Esc without unsaved changes MUST return to the Library at once. Undoing every change MUST count as no unsaved changes.

#### Scenario: Save
- GIVEN a draft with a deleted step
- WHEN the user presses `s`
- THEN the library service receives the opened recording and the edited steps, and `Saved.` is shown

#### Scenario: Discard declined
- GIVEN unsaved changes
- WHEN the user presses Esc and then `n`
- THEN the editor stays open with the draft unchanged

#### Scenario: Discard confirmed
- GIVEN unsaved changes
- WHEN the user presses Esc and then `y`
- THEN the Library is shown and nothing was saved

### Requirement: Pasted text only types

The TUI MUST turn on bracketed paste while it holds the terminal and turn it off when it restores the terminal. Between the paste markers only typing into the focused field MUST take effect: a pasted newline MUST NOT apply or submit a field and pasted letters MUST NOT run commands. A terminal without bracketed paste delivers a paste as plain keys.

#### Scenario: Newline in a paste
- GIVEN the editor's pause field is open and empty
- WHEN `3`, a newline and `0` are pasted
- THEN the field stays open, and Enter then sets a pause of 30 s

#### Scenario: Paste outside a field
- GIVEN the editor is browsing its steps
- WHEN `dds` is pasted
- THEN no step is deleted and nothing is saved
