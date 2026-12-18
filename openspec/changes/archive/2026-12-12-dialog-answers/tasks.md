# Tasks: Dialogs are answered by page and ordinal

Delivery: one pull request from `feat/dialog-answers` onto
`feat/mcp-recording-editing`. At most 95 changed paths against it. Strict TDD
per task: RED (failing for the right reason) -> GREEN -> triangulate ->
REFACTOR. Commit per work package, Conventional Commits, no AI attribution,
`LEFTHOOK_EXCLUDE=test-coverage`.

## WP1. Event shape and capture (commit: `feat: store a per-page ordinal and the text of every dialog`)

1. [x] RED/GREEN: `RecordingEvent` dialog fields; loader derives ordinal and
   default value for old files, refuses a bad ordinal, writes schemaVersion 3
   for an unanswered dialog.
2. [x] RED/GREEN: strict parser, MCP schema and guide for the new keys and
   `action: null`.
3. [x] RED/GREEN: the capture counts dialogs per page when they open; the
   native closure carries the default value; `dialogToEvent` stores both.

## WP2. Script matching (commit: `feat: answer replay dialogs by page and ordinal`)

4. [x] RED/GREEN: `renderPageHooks` registers every page with ordinal entries.
5. [x] RED/GREEN: prelude matching with skipped steps, ask or fail, stdin
   answer line; goldens change only by the new registration.

## WP3. Replay plumbing (commit: `feat: ask for a missing dialog answer during a replay`)

6. [x] RED/GREEN: marker parsing, `pendingDialog`, `answerDialog`, the
   ask flag in the spawn environment; MCP and tests never set it.
7. [x] RED/GREEN: command line `DialogAsker`, TTY wiring, failure without one.
8. [x] RED/GREEN: TUI replay screen: state, keys, prompt field, rendering.

## WP4. Editor and descriptions (commit: `feat: ask for a missing dialog answer before saving and show dialog text`)

9. [x] RED/GREEN: editor answer mode and save gate.
10. [x] RED/GREEN: dialog text in `describeStep`, the TUI and the timeline.

## WP5. Proof, docs and archive

11. [x] Integration: a generated script with a gap, asked and unasked.
12. [x] README, SECURITY.md, specs merged, change archived.
13. [x] Gates: `pnpm quality`, coverage, build.

## Apply notes

- The command line writes its question to stderr, so stdout keeps only the step lines.
- The editor keeps the dialog being asked in a `dialog-answer` mode; `Ctrl+D` dismisses a prompt because `Esc` cancels the save.
- A dialog answer on the replay screen and in the editor shares the `respond-dialog` intent; the screen router picks the flow.

