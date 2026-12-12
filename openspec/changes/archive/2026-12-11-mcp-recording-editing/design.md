# Design: MCP clients edit recordings safely

## Context

`mcp-recording-insight` gives a client with the `edit` grant `get_recording`
(the stored tree in `events`, a revision, masked placeholders),
`inspect_page`, the guide and the shared JSON Schema `$defs`. The library
already has an in-process serializer per folder, a content check before the
editor's `saveSteps` (`revisionOf` is `JSON.stringify` of the file as read),
and atomic writes of `recording.json` plus the regenerated `script.mjs`. The
MCP server already has a cross-process lock for `clients.json` (owner token,
backoff 10 to 200 ms, 10 s deadline, stale takeover by rename). DevBar, the
owner's reference, offers `undo_last_change` backed by backups, shows a diff,
and logs redacted audit entries; it has no structured error paths, which
this design adds.

## D1. Whole replacement, not patches

A client sends the complete `events` and `inputs`, as `get_recording`
returned them and changed. JSON patches over a tree whose indexes move with
every insertion are error-prone for a model, and a whole tree is validated
exactly like loading. Only `events`, `inputs` and `durationMs` change; name,
start URL, browser and certificate keep their TUI flows and their own rules.
`index` in a step is accepted and ignored except to pair steps in the diff.

```json
{
  "recording": "book-dentist",
  "revision": "9f2c4e1a7b3d5e60",
  "note": "Look for slots from the input date",
  "inputs": [ { "name": "from", "type": "date", "isRequired": false, "default": { "kind": "relative", "days": 1 } } ],
  "events": [ { "index": 0, "kind": "goto", "...": "..." } ]
}
```

## D2. Strict validation

The loader stays lenient for old recordings; MCP writes add
`parseEventsStrict` (script-library domain, two modules by step family). Per
kind it allows exactly the keys the recorder and the editor produce, checks
types and lengths against the contract limits, `offsetMs` integers from 0,
`pageId` known in run order (the first page or one opened earlier), `http`
or `https` URLs for `goto`, `wait-for-url` and `page-opened`, and locator
kinds with non-empty text. It collects at most one problem per step and at
most 20 in all; then the loader's own parser runs on the whole recording,
and the script is rendered, so "valid" means "loads and renders". Problems
come back as `{ path, message }` with the contract's field paths
(`events[4].where.range.date`), reusing `RecordingFormatError.field` from
slice 1.

## D3. Masked placeholders

`maskedFields(recording)` (mcp-server domain, shared with the view of the
previous change) lists every masked field of a revision: key
(`<index>/<field>`), field kind (`fill-value`, `url`, `text`), the stored
value and, for fills, the origin of the page at that step (the latest `goto`,
`wait-for-url` or `page-opened` URL of its `pageId` in run order).
`resolveMasked(base, payload)` (pure) walks the payload and:

- accepts `{ "masked": key }` only as a whole field of the same kind;
- for a fill value, requires the target fill to be sensitive and on the same
  origin, computed the same way over the payload;
- replaces the placeholder with the stored value;
- reports unknown keys and misuse as problems with their paths, and unused
  keys as warnings ("the masked value of step 3 is no longer used").

The base is the revision the client names, read under the lock; the stored
values never leave the composition and the domain function, and no result
holds them. A client can still write a new literal password: that is a value
it supplied, flagged by `isSensitive` like any recorded one.

## D4. Revisions, lock and write sequence

`update_recording` in composition:

1. Resolve the recording; take its lock (`recording.json.lock`).
2. Read the file; compare `sha256(revisionOf(content)).slice(0, 16)` with
   `revision`; on mismatch release and return `stale` with the current one.
3. Resolve placeholders, run strict validation, the parser and the renderer.
4. Write the history entry, then `recording.json` and `script.mjs` (the
   existing atomic `writeFiles`), then release.

The lock moves from `node-client-store.ts` to `src/shared/adapters/file-lock.ts`
(the dependency rules allow `src/shared/` everywhere) and both the client
store and the recording repository use it. `LibraryService` gets the lock
through its deps; `saveSteps`, `rename`, `changeBrowser` and certificate
writes take it too, inside the in-process serializer, so the TUI and the
MCP server never interleave. The editor's content check now runs under the
lock, which closes the window between check and write across processes.

## D5. History and undo

`history/<time>-<n>.json` per entry:

```json
{
  "version": 1, "at": "2026-12-09T10:21:04.120Z", "client": "claude-code",
  "tool": "update", "fromRevision": "9f2c4e1a7b3d5e60", "toRevision": "51aa0c9e33d2b7f4",
  "note": "Look for slots from the input date", "changed": 3,
  "diff": ["+ 2 repeat ≤12 until visible \"slot\"", "~ 3 click \"Next month\" moved into step 2"],
  "before": { "events": [], "inputs": [], "durationMs": 9400 }
}
```

- Newest 20 kept; listing skips damaged files; a damaged file never blocks a
  write. Each entry is at most the recording's own size, so a folder holds
  at most about 21 copies of a recording (≤ 20 MiB at the 1 MiB cap).
- `undo_last_change(recording)`: the newest `update` entry of this client
  that no later `undo` entry names; refused unless the current revision is
  its `toRevision`; the undo writes `before` and adds an `undo` entry with
  `undoes: <file name>`. Repeating walks back one change at a time.
- Restore (TUI) writes `before` of the chosen entry and adds a `restore`
  entry, with no revision condition: the owner decides, and the version being
  replaced stays in the history.

## D6. Diff

`step-diff.ts` (script-library domain, pure) pairs steps by `index` hints,
then by equal content, and describes each side with `describeStep` and the
run-log cleaners: `+` added, `-` removed, `~` changed or moved, at most 200
lines with a final "and N more". The same lines go to the tool result, the
history entry and the TUI; none holds a masked value, because the described
rows never show fill values or URL queries.

## Tools

| Tool | Permissions | Annotations | Result |
| --- | --- | --- | --- |
| `validate_recording` | edit | read-only | `isValid`, `revision`, `problems`, `warnings`, `diff` |
| `update_recording` | edit | destructive, not idempotent | `revision`, `warnings`, `diff`, or `stale` with `revision` |
| `undo_last_change` | edit | destructive | `revision`, `diff`, or the refusal |

Input schemas reuse the `$defs` of `step-schemas.ts`, extended with
`Masked`. Invalid and stale results are tool errors (`isError: true`) that
still carry the structured problems, so a client can fix and retry. The guide
gains a section on the edit loop: `get_recording` → `inspect_page` →
`validate_recording` → `update_recording` → `replay_recording`, and on
placeholders and warnings.

## Activity

Summaries: `book-dentist: valid`, `book-dentist: invalid, 2 problems`,
`book-dentist: updated, 3 changed`, `book-dentist: stale`,
`book-dentist: undone`. No content, no note.

## TUI

The MCP screen gains `h` (Changes). `ChangesScreen { entries, selected,
detail, confirm }`; `AppServices.library.changes()` lists entries across
recordings (newest 200), `restore(slug, entry)` writes. The detail shows the
note and diff lines, sanitized. The MCP screen hint line gains `h changes`
within 80 columns.

## Architecture

| Layer | Module | Change |
| --- | --- | --- |
| shared/adapters | `file-lock.ts` | moved from the client store |
| script-library/domain | `parse-events-strict.ts`, `strict-targets.ts`, `history-entry.ts`, `step-diff.ts` | new, pure |
| script-library/application | `library-service.ts`, `recording-edits.ts`, `ports/recording-repository.ts` | lock in writes; check, replace, undo, restore, list |
| script-library/adapters | `file-system-recording-repository.ts`, `file-system-history.ts` | lock, history files |
| mcp-server/domain | `editing-tools.ts`, `masked-fields.ts`, `resolve-masked.ts`, `tool-catalog.ts`, `tool-arguments.ts`, `step-schemas.ts`, `editing-guide.ts`, `recording-view.ts` | tools, placeholders |
| mcp-server/application | `editing-handlers.ts`, `tool-calls.ts`, `ports/recorder-tools.ts` | handlers |
| mcp-server/adapters | `node-client-store.ts` | uses the shared lock |
| composition | `mcp-recorder-tools.ts`, `mcp-editing.ts`, `create-app-services.ts` | wiring, revision hash |
| tui | `app-state.ts`, `app-action.ts`, `intent.ts`, `keymap.ts`, `reduce-changes.ts`, `changes-flow.ts`, `ports/app-services.ts`, `changes-screen.ts`, `screen-router.ts` | Changes view |

## Security

- Writes need `edit`, which is off by default and asked for; remote transport
  stays off; nothing a client sends is executed: steps are data, rendered by
  the same renderers as recorded steps, and strict validation refuses unknown
  keys, unknown kinds and non-http URLs.
- Secrets: placeholders are resolved only in the domain function and the
  composition, pinned to field kind and origin, and never returned; history
  files sit in the gitignored recording folder with the same plaintext as
  `recording.json`.
- Every write holds the lock and the revision check, and keeps the previous
  version; undo and restore are themselves reversible.

## Timing and progress

Edits do not change replay timing rules. A client that inserts steps chooses
their `offsetMs`; the guide says to place them between their neighbors, and
`durationMs` grows when an offset passes it. Validation and update are
bounded by the payload limits and finish in well under a second.

## File forecast

About 70 changed paths against `feat/mcp-recording-insight`: 34 source, 25
tests, 11 docs. The list is in tasks.md.

## PR #23 tasks advanced (none completed in full)

- "- [ ] Add stdio server using shared services with list/describe/run/status/
  cancel/validate tools and structured schemas." (the validate tool)
- "- [ ] Add migration/persistence and concurrent revision checks; verify
  older recordings still replay." (revision checks across processes)
- "- [ ] Specify dynamic MCP tools, optional editing permissions, reviewable AI
  selector repair and community n8n node." (reviewable AI edits: validate,
  diff, update, undo, restore)

## Follow-ups

- Editing name, start URL, browser and certificate over MCP.
- History for TUI editor saves; a Library marker for recently changed
  recordings.
- An ask-first mode for updates once a pending-call queue exists.
- JSON patch input for very large recordings.
