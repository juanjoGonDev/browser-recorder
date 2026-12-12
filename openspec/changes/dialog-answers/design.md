# Design: Dialogs are answered by page and ordinal

## Context

The recorder emits a `dialog` step when the user answers (or the browser
reports the native answer); a dialog answered while paused is dropped. The
generated script registers `rt.expectDialogs(page, entries)` only for pages
that have dialog steps and answers from a queue (`nextLive`), skipping the
expectations of branches that did not run. Stdout markers (`::step`, `::skip`)
flow to `parseProgressLine`; stdin carries the certificate hand-off and
`abort`. MCP replays and the command line reuse `launchReplay`.

## D1. Event shape

`dialog` gains `ordinal: number` (>= 1, per page), `defaultValue: string`
and `action: 'accept' | 'dismiss' | null`. The ordinal is counted by the
capture when the dialog opens, so an omitted answer leaves a gap instead of
shifting later answers. The loader derives a missing ordinal from the order of
the page's dialog steps (pre-order over branches) and a missing
`defaultValue` as `''`; it is never rewritten on disk by a read. A recording
holding an unanswered dialog is written as schemaVersion 3 so older releases
refuse it instead of dismissing it. MCP strict validation requires the new
keys, allows `action: null`, and the guide and schemas say so.

## D2. Matching in the script

`expectDialogs(page, entries)` is registered for every page, with its entries
possibly empty. The page counts the dialogs it receives; the number of the
dialog is the count, moved up once for every skipped step's entry whose
ordinal is not above it. The entry with that ordinal answers when its action is
set; otherwise (no entry, or `action: null`) the dialog is unanswered.

## D3. Unanswered dialogs

The caller states whether it can ask: `BROWSER_RECORDER_ASK_DIALOGS=1` in the
script's environment, set only by the TUI and by the command line with a
terminal. Without it the script fails the run with
`The <type> dialog "<text>" on <page> (number N) has no recorded answer ...`
and the dialog is dismissed so no page stays blocked. With it the script
prints `::dialog <id> <json>` (type, message, default value) and waits for
the stdin line `dialog <id> <json>` (action, text); the asks are serialized so
one is in flight. `abort` still wins at any time.

## D4. Plumbing

`parseProgressLine` reads the marker, `ReplayProgress.pendingDialog` holds it
until `LiveReplay.answerDialog` writes the stdin line (the same `writeStdin`
the abort control uses) and clears it. The TUI reuses `DialogView` and the
`respond-dialog` intent on the replay screen with its own prompt field; the
command line gets a `DialogAsker` port (readline on a terminal, absent
otherwise) driven by the run view. MCP never sets the flag.

## D5. Editor and descriptions

Saving an editor draft that holds an unanswered dialog opens a small answer
mode on the first one (`a` accept, `d` dismiss, text and Enter for a prompt,
Esc cancels the save); answering saves the next one, then the draft. Step
descriptions in `describeStep` and the TUI show `type "text"`.

## Alternatives rejected

- Keeping the FIFO and marking unanswered entries: still shifts when a step
  is deleted, and cannot name the dialog that was never recorded.
- A per-recording default answer: answers dialogs nobody saw.
