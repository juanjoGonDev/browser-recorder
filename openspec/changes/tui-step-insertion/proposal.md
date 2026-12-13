# Insert any supported recording event in the TUI editor

## Why

The editor can only change or remove steps that already exist. Users cannot construct workflows in a new recording or add steps needed by a loop without another client.

## What changes

- Add a TUI editor action that inserts a complete event from JSON, including every currently supported event kind and composite workflow event.
- Validate the candidate through the same recording loader used by save, preserve branch/tab ordering rules, and make insertion one undoable draft change.
- Mask value-bearing fields while JSON is being composed so inserting a sensitive event does not echo its typed value into the terminal.

## Scope boundaries

- Keep save/discard behavior and on-disk format unchanged.
- Do not provide a second event schema or silently fill in incomplete events; the user supplies a complete event object and the recording validator remains authoritative.
- Do not read or write recordings outside the library service.
