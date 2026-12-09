# Proposal: recording editor

## Intent

Today a recording is fixed by hand-editing `recordings/<slug>/recording.json`.
Owners edit the wrong checkout's folder, break the JSON, or cannot tell which
step makes the page reload. Add an editor screen to the TUI that opens a saved
recording from the Library, shows every step with what navigation it causes,
and changes the steps through a validated in-memory draft that is saved
through the library service.

This is the editor MVP of the "guided TUI plus validated JSON editing" part of
the `automation-workflows` proposal (PR #23). It edits the current schema
version 2 recording: no workflow schema, branches, REST or MCP.

## Scope

In:

- Library `e` opens the selected recording in an editor screen.
- Every step is listed with its number, kind, tab, offset, navigation effect
  and a short terminal-safe summary. Password values stay masked.
- The navigation column says which step loads a URL, reloads, goes back or
  forward, opens or closes a tab, makes the page navigate, and which earlier
  step a `wait-for-url` waits for.
- Operations on a draft: delete a step, move a step up or down, edit the text
  typed by a fill, the URL of a `goto` or `wait-for-url`, and the pause before
  a step; undo the last change.
- Defined timing rules for delete, move and pause edits, so offsets stay
  non-decreasing and the steps not involved keep their offsets.
- A step order that would run a step on a tab before it opens or after it
  closes is refused.
- Save validates the draft with the same rules as loading, refuses when the
  file changed on disk since it was opened, and writes `recording.json` and the
  regenerated `script.mjs` through the library service. Leaving with unsaved
  changes asks for a confirmation.
- README section for the editor.

Out (follow-ups in design.md): redo, adding or duplicating steps, editing
locators, keys, select values, dialog answers and file names, external `$EDITOR`
JSON editing, source preview, the workflow schema of `automation-workflows`.

## Capabilities

Modified: `tui` (Library action, editor screen), `script-library` (save edited
steps). `script-generation` only moves its step-kind rules to the shared kernel
so the editor and the generator read one definition.

## Approach

Pure draft operations and navigation analysis in `src/tui/domain/`, an editor
reducer and keymap following the existing screen pattern, one editor flow in
`src/tui/application/`, and a renderer in `src/tui/render/screens/`. The TUI
reaches persistence only through the `AppServices` port; the composition root
delegates to a new `LibraryService.saveSteps`.

## Risks

- A reordered step can break replay (a step on a tab before it opens). The
  editor refuses such orders and shows which step each `wait-for-url` waits for.
- A concurrent hand edit could be overwritten. Save compares the recording on
  disk with the one the editor opened and refuses on any difference.
- Recorded text is untrusted: every value shown or edited is sanitized, and
  sensitive fill values are never rendered.

## Success criteria

- A user deletes, moves and edits steps, saves, and the next replay runs the
  edited `script.mjs`.
- A broken draft or a file changed on disk is refused with nothing written.
- All quality gates pass; no new runtime dependency.
