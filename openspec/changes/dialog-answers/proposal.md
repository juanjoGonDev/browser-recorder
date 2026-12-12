# Proposal: Dialogs are answered by page and ordinal, never by queue order

## Intent

The replay prelude answers native browser dialogs (`alert`, `confirm`,
`prompt`, `beforeunload`) from a first-in first-out queue per page. A dialog
that has no recorded answer (one answered while paused is deliberately not
recorded, an editor deleted its step, or a page now opens one more) takes the
next dialog's answer, so a replay can accept something the user never
accepted. A dialog nobody recorded at all is dismissed in silence.

## Scope

In:

- A `dialog` step stores its per-page `ordinal` (1 for the first dialog the
  page opened in the session, counted when it opens, answered or not), the
  dialog `message`, `dialogType` and the prompt `defaultValue`. Its `action`
  may be `null`: no answer.
- Replay matches an answer by page and ordinal. A dialog with no recorded
  answer is asked for when the replay runs from the TUI or from the command
  line with a terminal: the replay prints a new stdout marker, the answer
  comes back over stdin the way `abort` does, the dialog text is shown with
  Accept and Dismiss (a text field for a prompt).
- Without a terminal, and always over MCP, the replay fails at once with a
  clear error naming the dialog; it never waits (MCP stdout is protocol).
- The step editor asks for a missing dialog answer before it saves.
- Wherever a dialog step is described (step lines, run log, editor, timeline)
  its text is shown.
- Old recordings without ordinals load and replay: the ordinal is derived from
  the order of the dialog steps on each page when the file is read.

Out: answering dialogs the recording never saw with a stored default; a
policy such as "always accept"; changing how the recorder asks for answers.

## Risks

- A recording edited so that dialog steps moved or were deleted now asks (or
  fails) instead of shifting answers: intended, and the editor says so.
- A page that opens a dialog the recording never saw (an `alert` on a new
  banner) used to be dismissed silently and now stops an unattended replay.
- The dialog text is page-controlled: it is sanitized before it reaches a
  terminal, and typed answers are still redacted from the run log.

## Success criteria

- A confirm opened while paused and a later recorded confirm: the later one
  gets its own answer, the earlier one is asked for or fails; never the
  later answer.
- Over MCP and without a terminal the replay ends with an error that names
  the dialog; with a terminal the person answers and the replay continues.
- A recording saved before this change replays exactly as before.
