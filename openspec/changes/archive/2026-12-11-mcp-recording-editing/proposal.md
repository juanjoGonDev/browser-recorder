# Proposal: MCP clients edit recordings safely

## Intent

With `mcp-recording-insight` an AI client can read a recording, inspect the
page and replay with inputs, but cannot change anything. The owner's goal is
to say "adapt the script so it looks for bookings from this date" and have the
client do it: declare the input, bind the date field, turn the slot click into
a pick-first and wrap the paging in a repeat. This change adds the write side,
with the safeguards PR #23 asked for: an opt-in permission, validation,
preview, revision checks, and never arbitrary code.

Second of two MCP changes (see `mcp-recording-insight` for the split).

## Scope

In:

- `validate_recording` (edit): check a proposed `events` and `inputs` against
  the current revision without writing; return every problem with its exact
  field path, warnings, and a readable diff of what would change.
- `update_recording` (edit): the same payload plus the expected revision;
  refuse a stale revision, validate before writing, keep the previous version
  in the recording's history, write `recording.json` and regenerate
  `script.mjs`, and return the new revision and the diff.
- `undo_last_change` (edit): put back the version before this client's newest
  change to a recording, only if nobody changed it since.
- Masked values survive edits: a placeholder from `get_recording` keeps the
  hidden value where it was (same field, same site), is never revealed, and
  is never erased by accident; dropping one is a warning.
- Strict validation of every step a client sends, so a client can only write
  what the recorder itself could have recorded or the editor could build.
- History: the last 20 versions per recording, with time, client, tool and
  diff; restore from the TUI.
- TUI: a Changes view on the MCP screen lists which client changed which
  recording and when, shows the diff, and restores a version after a y/n.
- Writes to a recording are serialized across processes (TUI and MCP server).
- Activity entries for edits, from the fixed vocabulary.

Out (follow-ups): editing the name, start URL, browser or certificate over
MCP (they keep their TUI flows); history of TUI editor saves; remote
transport; any code a client could send.

## Risks

- A client could try to move a password to another site: placeholders are
  pinned to their field kind and to the origin they were recorded on.
- The loader is lenient with old recordings; MCP writes use a strict
  validator for every step kind, so a client cannot write a step the loader
  would accept but the recorder never produces.
- The TUI and the MCP server write the same files: a shared cross-process
  lock plus the revision check keep each write whole and refuse stale ones.

## Success criteria

- A client with `edit` adapts a plain booking recording into the cookbook
  recording through validate, update and replay, without seeing the stored
  password, and the password still works after the edit.
- A stale update is refused with the current revision; undo restores the
  previous version; the owner sees the change and can restore it in the TUI.
