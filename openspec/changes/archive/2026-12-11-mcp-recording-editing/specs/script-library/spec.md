# Delta for script-library: history and cross-process writes

## MODIFIED Requirements

### Requirement: Storage layout

Each recording MUST live at `recordings/<slug>/recording.json` (metadata and events) and `script.mjs`. The `runs/` entry inside the recording directory MUST be reserved for replay run logs (`runs/<timestamp>/run.json` and its `page-<tab>` evidence files) and the `history/` entry for previous versions (`history/<time>-<n>.json`); the library MUST NOT treat either as part of the recording data, and their presence, absence or content MUST NOT make a recording invalid or change its listing. A lock file `recording.json.lock` MAY exist while a write runs. `recordings/` MUST be gitignored.
(Previously: no `history/` entry and no lock file.)

#### Scenario: Create
- GIVEN name "Login Flow"
- WHEN a recording is created
- THEN directory `recordings/login-flow/` exists with `recording.json` containing name, optional start URL, createdAt

#### Scenario: Runs folder ignored by listing
- GIVEN a valid recording whose directory holds `runs/` with run folders, and another with a corrupt `runs/` entry (a file instead of a folder)
- WHEN listing
- THEN both recordings are returned as valid and unchanged

#### Scenario: History ignored by listing
- GIVEN a valid recording whose directory holds `history/` with a damaged entry
- WHEN listing
- THEN the recording is returned as valid and unchanged

#### Scenario: Runs not created by the library
- GIVEN a recording that was never replayed
- WHEN it is created, renamed or regenerated
- THEN no `runs/` entry is created by the library

## ADDED Requirements

### Requirement: Writes serialized across processes

Every write of `recording.json` MUST hold the recording's lock file, so the TUI and an MCP server process never interleave their writes to one recording. The lock MUST carry an owner token, MUST be released when the write ends, and MUST be taken over when it is older than its stale time; waiting for it MUST end within 10 seconds with a clear error that writes nothing. The revision check of `saveSteps` and of MCP updates MUST run while the lock is held.

#### Scenario: TUI and MCP save at once
- GIVEN the TUI editor and an MCP client both opened revision A
- WHEN both save at the same moment
- THEN one write lands and the other is refused as changed, and the file is one of the two whole versions

#### Scenario: Abandoned lock
- GIVEN a lock file left by a process that died
- WHEN a save runs after the stale time
- THEN it takes the lock over and writes

### Requirement: Recording history

Before an MCP update, an MCP undo or a TUI restore writes a recording, the library MUST add an entry to its `history/` folder holding the time, the client name (or `TUI`), the tool (`update`, `undo` or `restore`), the revisions before and after, the note, the diff lines, and the `events`, `inputs` and `durationMs` from before the write. It MUST keep the newest 20 entries and delete older ones. Restoring an entry MUST put back its `events`, `inputs` and `durationMs`, keep every other field as it is now, regenerate `script.mjs` and add its own entry, so a restore can be restored. History entries hold the same plaintext as `recording.json` and MUST stay inside the recording's folder; renaming or deleting the recording MUST carry or delete them with it. A damaged entry MUST be skipped when listing and MUST NOT block a write.

#### Scenario: Bounded history
- GIVEN a recording with 20 history entries
- WHEN another update is written
- THEN the history holds the newest 20 entries

#### Scenario: Restore keeps later renames
- GIVEN an MCP update followed by a rename in the TUI
- WHEN the owner restores the version before the update
- THEN the steps and inputs are the old ones and the name is the new one
