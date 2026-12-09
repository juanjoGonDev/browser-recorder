# Design: recording editor

## Context

`recording.json` is the source of truth and `launchReplay` regenerates
`script.mjs` from it before every run. The editor therefore edits the
recording's `events` and `durationMs` only; nothing edits the script. The
owner's `automation-workflows` design asks for "an EditorScreen and
actions/reducers/intents/ports following the existing TUI architecture" with an
explicit Save/Discard, a draft, undo and validation before any write. This
change is that screen for the schema version 2 recording.

## Architecture

```
Library (e) ──► EditorFlow.open ──► AppServices.library.load
                    │
   keys ─► keymap-editor ─► intents ─► editor-intents ─► store.dispatch({type:'editor'})
                                                    │
                                     reduce-editor (pure) ─► edit-steps / page-order
                                                    │
   render-app ─► editor-screen ─► editor-rows ─► step-navigation
                    │
   s ─► EditorFlow.save ─► AppServices.library.saveSteps ─► composition ─► LibraryService.saveSteps
```

| Layer | Module | Responsibility |
| --- | --- | --- |
| shared/domain | `step-kinds.ts` (moved from script-generation) | `isFollowUp`, `isPassive` and the new `armsNavigation`: one definition for the generator and the editor |
| tui/domain | `editor-state.ts` | `EditorScreen`, `EditorMode`, `StepDraft`, `EditorChange`, `isDirty` |
| tui/domain | `edit-steps.ts` | pure draft operations and the timing rules |
| tui/domain | `page-order.ts` | tab open/close order check |
| tui/domain | `step-navigation.ts` | navigation effect of every step |
| tui/domain | `editor-input.ts` | parse a pause, validate a URL, format seconds |
| tui/domain | `reduce-editor.ts` | the editor screen's state machine |
| tui/domain | `keymap-editor.ts` | keys per editor mode |
| tui/application | `editor-flow.ts`, `editor-intents.ts` | open, save, Esc and the discard answer; intent handlers |
| tui/render | `screens/editor-screen.ts`, `screens/editor-rows.ts` | the frame |
| script-library | `LibraryService.saveSteps` | conflict check, validation, atomic write |
| composition | `create-app-services.ts` | wires the port to the service |

The pure step operations live in the TUI domain, like every other screen's
domain (`browser-picker`, `certificate-picker`): the reducer must stay pure and
synchronous, and features cannot import each other. When the
`automation-workflows` schema lands, the operations move with it.

`step-kinds.ts` moves to the shared kernel instead of being copied: the
navigation column must name the same trigger the generated script arms, and
two copies of that rule would drift.

## Draft and undo

`EditorScreen` holds `recording` (as opened or last saved), `draft`
(`events` and `durationMs`), `history` (previous drafts, newest last, at most
`UNDO_LIMIT = 100`), the list cursor, a mode, an error and a notice.

- A change pushes the current draft and replaces it. Arrays are immutable, so a
  snapshot costs one array of references.
- `isDirty` compares the draft's `events` array and `durationMs` with the
  opened recording by reference. Undo restores the very array, so undoing every
  change is clean again.
- A move session (`m` … drop) pushes once, on its first actual move, so one
  undo reverts the whole move. An edit that produces the same value pushes
  nothing.

Modes: `browse`, `move { hasMoved }`, `edit { field, input, index }` where
field is `text`, `url` or `pause`, and `confirm-discard`.

## Timing rules (decision)

Offsets are absolute milliseconds from session start and replay sleeps until
each one in recorded mode, so they must stay non-decreasing.

- **Pause before step i** = `offset[i] - offset[i-1]` (`offset[0]` for the
  first), never below 0.
- **Delete**: every other step keeps its offset; the next step absorbs the
  deleted pause; `durationMs` unchanged. Rationale: the time before a removed
  step was usually the page loading; folding it into the next step keeps the
  replay as patient as the recording, and nothing after the deleted step moves.
  To shorten it, edit the next step's pause.
- **Move one place** (swap with the neighbour): with `start` the offset before
  the pair (0 at the top), the step that ends up first gets
  `start + its own pause`, the other ends at the pair's old end offset. Both
  keep their pauses and nothing outside the pair moves. The pause taken by the
  lower step is clamped to the pair's span so a legacy file with decreasing
  offsets never produces an offset before `start`.
- **Pause edit**: the step is placed at `previous offset + pause`; it and every
  later step shift by that difference; `durationMs` shifts too, never below the
  last offset.
- Text and URL edits keep every offset.

Editing absolute offsets was rejected: it lets a user break the order, while
the pause model cannot.

## Tab order guard (decision)

A step on a tab before its `page-opened`, on a tab with no `page-opened`, or
after its `page-closed` makes the generated script throw (`page2` is used
before `const page2` or never declared). `pageOrderProblem(events)` returns the
first such step; tab 1 exists before any step. An operation is refused only
when the result has a problem and the opened draft had none, so an odd
hand-edited file stays editable but the editor never makes a sound recording
unsound. Messages name the step and tab, for example
`Step 4 would run on tab 2 before the step that opens it.`

A `page-opened` with cause `action` renders as `rt.nextPage()`, which waits
for the next tab to open, so it also needs its opener: walking back from it,
skipping follow-ups and passive steps, and only on `openerPageId` when that is
known, the nearest step must be one that can open a tab, not a `goto`,
`reload`, history step or tab step (`hasOpener`). Otherwise the problem is
`no-opener`: `Step 3 would wait for tab 2 to open with no earlier action to
open it.` (added in review; see "Review fixes").

## Navigation effects (decision)

`navigationEffects(events)` walks the steps once, remembering per tab the
latest step that `armsNavigation` (not a follow-up, not passive, not a
`page-opened`), exactly as `generate-script` arms `rt.waitForNavigation`:

| Step | Effect | Column |
| --- | --- | --- |
| `goto` | loads | `loads` |
| `reload` | reloads | `reloads` |
| `go-back` / `go-forward` | history | `back` / `forward` |
| `page-opened` / `page-closed` | tab | `new tab` (`no opener` in warning style when `hasOpener` fails) / `closes tab` |
| acting step a later `wait-for-url` waits for | navigates | `navigates` |
| `wait-for-url` | waits | `after #N`, or `no trigger` in warning style |

A `goto` that a `wait-for-url` follows (a redirect) keeps `loads`; the wait
row still names it. The column width is 10 cells.

## Fields

- **Text** (`fill`): any text; prefilled with the current value, except a
  sensitive fill, which starts empty, is masked one bullet per typed character
  (as the certificate password) and refuses an empty value so an accidental
  Enter cannot erase a password nobody can see.
- **URL** (`goto`, `wait-for-url`): trimmed, must parse, http or https only.
- **Pause**: seconds, `^\d{1,4}([.,]\d{1,3})?$`, at most 3600; `,` accepted
  for locales that write decimals with a comma. Prefilled with the current
  pause (`1.204`).
- `e` on any other kind explains that only its pause can be edited. Locators,
  keys, select values, dialog answers and file names are follow-ups.

The edit row reuses `renameRow` with a label parameter. A prefilled value is
sanitized for display (control characters become `·`, one code unit each, so
the cursor index stays valid) because recorded text is untrusted.

## Keys

| Mode | Keys |
| --- | --- |
| browse | `↑↓`/`k j`, `PgUp`/`PgDn` select; `e` edit text or URL; `p` pause; `m` move; `d` delete; `u` undo; `s` save; `Esc` back |
| move | `↑↓`/`k j` move the step; `Enter`, `Esc` or `m` drop |
| edit | type; `Enter` apply; `Esc` cancel |
| confirm-discard | `y` discard; anything else keeps editing |

Pasting (added in review): the terminal turns on bracketed paste
(`ESC[?2004h`, off on restore) and the controller drops every intent but
`edit-text` between readline's `paste-start` and `paste-end` keys, on every
screen. A pasted newline therefore never applies a field and pasted letters
never run browse commands. Chosen over treating a newline as text, which would
put a line break in a single-line field, and over dropping newlines in the
adapter, which still let a paste outside a field run commands. A terminal
without bracketed paste sends plain keys, as before.

`keyId` lowercases printable keys and ignores Shift on named keys, so a grab
mode is used instead of Shift+arrows or upper-case letters, and it works the
same on Spanish and US layouts. Delete has no confirmation because undo is one
key away and nothing is written before Save. `q` is not bound in the editor;
`Ctrl+C` quits without saving, as the owner's design says there is no implicit
save on exit.

## Rendering

Body blocks for `fitBody`: summary line (`N steps · m:ss · unsaved changes`,
position at the right), rule, step rows (selected row required), the selected
step's detail line, and a status block per mode (field, move hint, discard
question, error or notice; required). An empty draft says `No steps left:
press u to undo or esc to leave.` only when there is history to undo, and
`No steps: press esc to leave.` otherwise. Row columns: marker, number, offset
(`+MM:SS.mmm`), kind (13), tab (`tab N`), navigation (10), summary. The offset
column is dropped first and the tab column second while the summary would get
fewer than 16 cells. The summary is `describeEvent` without its page tag
(`describeEventDetail`), which already masks sensitive fills and sanitizes.

## Save path (decision)

Revised in review (see "Review fixes"). The editor opens a recording with
`AppServices.library.openForEdit(folder)`, which returns an
`EditableRecording { folder, revision, recording }`: the Library folder, the
file's content as read (`JSON.stringify` of the parsed file, unknown keys
included) and the parsed recording.
`saveSteps(opened, steps): Promise<EditableRecording>` delegates to
`LibraryService.saveSteps`, which:

1. builds `parseRecording({ ...opened.recording, events, durationMs })`: the
   same rules as loading;
2. under the per-folder serializer, reads the file in `opened.folder` again
   and refuses, writing nothing, with `The recording changed on disk since it
   was opened. Discard and open it again.` unless its content equals
   `opened.revision` or already equals the new recording apart from
   `updatedAt` (a retry after `recording.json` landed and `script.mjs` did
   not). This catches hand edits, which do not touch `updatedAt`, to any key;
3. `writeFiles` renders the script before writing (an unsupported step throws
   first) and writes `recording.json` then `script.mjs` in `opened.folder`,
   each atomically, and returns the stamped recording; the next base is that
   folder, its content and the recording.

## Security

- No sensitive value is rendered; the edit field for one starts empty and
  masked. Nothing in this change logs or prints step values.
- Every recorded string shown passes through `sanitize`.
- The slug comes from the opened recording and the repository already rejects
  unsafe slugs; no path is built from user input.

## File budget

About 55 changed paths against `feat/recording-restart-pause` (limit 95).

## Version

No bump: the parent pull request keeps the unreleased 0.3.0, and this change
ships in it (reverted from 0.4.0 in review).

## Follow-ups

- Redo; add, duplicate and disable steps.
- Edit locators, keys, select values, dialog answers, file names and tabs.
- External `$VISUAL`/`$EDITOR` JSON editing with validation, and a generated
  source preview.
- Show the recording's folder in the editor header so a user sees which
  checkout it edits.
- `changeBrowser` and `assignCertificate` load by folder but write to the
  JSON `slug`, the same class of bug the editor's save had; give them the
  folder too.
- Warn when an operation changes which step a `wait-for-url` waits for.
- Keep the Library selection when coming back from the editor or the timeline.
- Move the step operations into the `automation-workflows` capability with the
  version 3 schema.

## Apply reconciliation

Where the implementation differs from the plan above, the code wins and this
section records why.

- `editor-state.ts` was not created: `EditorScreen`, `EditorMode` and
  `EditorField` live in `app-state.ts` beside every other screen, `StepDraft`
  in `edit-steps.ts`, `EditorChange` in `app-action.ts` and `isDirty` in
  `reduce-editor.ts`. A new `editor-edits.ts` opens and applies the edit field
  so `reduce-editor.ts` stays under the file limit.
- `EditorChange` kinds are `apply-edit` and `close-mode` (not `submit-edit` and
  `cancel-mode`), so they do not read like the Library's own actions. The edit
  mode holds `field` and `input` only; the selected step is the cursor.
- The edit row uses `renderField` with a label, not `renameRow`: it already
  masks one bullet per character, which the password edit needs.
- The Library hints drop `↑↓ move` to make room for `e edit`; with it the
  bar no longer fit 80 columns and `esc back` was cut. The arrows still work.
- The file budget ended at about 57 changed paths.

## Review fixes

An independent review of the branch found these; each was fixed with a
failing test first.

- High: `saveSteps` addressed the file by the `slug` inside the JSON, while the
  Library and the editor address it by folder, so a hand-copied folder saved
  into its original. The editor now keeps the folder from `openForEdit`, and
  Save reads, compares and writes only there.
- Stale check: comparing two `parseRecording` results let a hand-added unknown
  key compare equal and be erased. The base is now the file's content as read,
  every key included. Deviation from the review, which asked for the raw file
  text: the content is compared as `JSON.stringify` of the parsed file, so a
  whitespace-only reformat is not a change. Raw text would need a new
  repository port method in the adapter and every fake for no data-safety
  gain, since a reformat loses nothing and Save rewrites the formatting anyway.
- Half-written save: a retry after `recording.json` landed and `script.mjs`
  failed reported "changed on disk" forever; content equal to the draft being
  saved, apart from `updatedAt`, is now accepted.
- Tab order: a popup moved above its click, or whose click was deleted, made
  the replay wait for a tab that never opens. `no-opener` closes that gap, and
  the navigation column shows `no opener`.
- Paste: a newline in a paste applied the field and the rest of the paste ran
  as browse commands. Bracketed paste now confines a paste to typing.
- An editor opened with no steps offered `u` with nothing to undo.
- The undo-limit test now proves the newest 100 drafts are kept.
- The version stays 0.3.0.
