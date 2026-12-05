# Proposal: review3-tui-fixes

Pass 3 of the self-review of the certificate vault found that real vault errors
are cut at the 40x10 minimum on the new recording and import forms, that
`fitBody` drops single lines although its contract says blocks stay or go
together, and that the main CI spec contradicts the merged package matrix.

## Scope

- D3-1: make every real vault message fully visible at 40x10 and 80x10 on both
  forms, with any focus.
- D3-2: make `fitBody` drop whole blocks; a focused label may go only through an
  explicit `compact` form of its block.
- D3-3: state the package matrix and the job naming in `repository-quality`.

## Approach for D3-1

Measured with the production messages in full `renderApp` frames:

- the home folder is shown as `~` in the vault messages, so the row count no
  longer depends on the user name (the folder segment is the only variable part);
- the legacy-provider message is shortened and keeps its instruction (re-export
  with AES-256);
- the relaunch notice replaces the legacy text instead of being appended, and is
  shortened so it fits as well;
- the focused field's label is droppable, but only after every other droppable
  block is gone and the error still needs the row.

Scrolling and a "press ? for details" hint were rejected: after the four changes
above every real message fits, which is smaller and keeps the error visible
without a new interaction.

## Out of scope

Run log, replay, signal handling and the child certificate inspector are owned by
a parallel change.
