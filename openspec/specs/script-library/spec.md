# Delta for script-library

## Requirements

### Requirement: Storage layout

Each recording MUST live at `recordings/<slug>/recording.json` (metadata and events) and `script.mjs`. The `runs/` entry inside the recording directory MUST be reserved for replay run logs (`runs/<timestamp>/run.json` and its `page-<tab>` evidence files) and the `history/` entry for previous versions (`history/<time>-<n>.json`); the library MUST NOT treat either as part of the recording data, and their presence, absence or content MUST NOT make a recording invalid or change its listing. A lock file `recording.json.lock` MAY exist while a write runs. `recordings/` MUST be gitignored.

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

### Requirement: Slug generation

Slugs MUST be lowercase, ASCII, hyphen-separated, and safe as a single path segment on all OSes. Collisions MUST get a numeric suffix.

#### Scenario: Unsafe characters
- GIVEN name `../My Test: "A/B"`
- WHEN slugified
- THEN the slug is `my-test-a-b` with no separators or dots-only segments

#### Scenario: Collision
- GIVEN `login-flow` exists
- WHEN another "Login Flow" is created
- THEN the slug is `login-flow-2`

#### Scenario: Reserved name
- GIVEN name `CON` or an empty/symbol-only name
- WHEN slugified
- THEN a valid fallback slug is produced or validation rejects an empty name

### Requirement: Listing

The system MUST list recordings sorted by createdAt descending and skip invalid directories without failing.

#### Scenario: Corrupt entry
- GIVEN one directory has invalid JSON
- WHEN listing
- THEN valid recordings are returned and the corrupt one is reported as invalid

### Requirement: Rename

Rename MUST update the name and move the directory to the new slug atomically, and MUST refuse if the target slug exists. Everything in the directory, including `runs/`, MUST be carried to the new slug.
(Previously: nothing stated about `runs/`)

#### Scenario: Collision
- GIVEN `a` and `b` exist
- WHEN `a` is renamed to "B"
- THEN rename fails with a conflict error and both remain unchanged

#### Scenario: Same slug
- GIVEN `my-test` is renamed to "My Test!"
- WHEN slugs match
- THEN only the display name changes

#### Scenario: Runs carried by rename
- GIVEN recording `a` with three run folders
- WHEN renamed to "Z"
- THEN `recordings/z/runs/` holds the same three folders with their files and `recordings/a` no longer exists

### Requirement: Delete

Delete MUST remove the whole directory, including `runs/` and its evidence, only after explicit confirmation.
(Previously: nothing stated about `runs/`)

#### Scenario: Declined
- GIVEN the user is asked to confirm
- WHEN the user answers no or presses Esc
- THEN nothing is deleted

#### Scenario: Confirmed
- GIVEN confirmation is given
- WHEN delete runs
- THEN the directory no longer exists

#### Scenario: Runs deleted with the recording
- GIVEN a recording with run folders and evidence
- WHEN delete is confirmed
- THEN neither the recording directory nor any run or evidence file remains

#### Scenario: Windows file locks on delete
- GIVEN a replay's browser has just exited and still holds a file under the recording directory, so deleting it fails with EBUSY or EPERM for a moment
- WHEN delete runs
- THEN the deletion is retried (up to 10 retries, 100 ms linear backoff) and the directory no longer exists once the lock is gone

#### Scenario: Locked evidence file
- GIVEN an evidence file under `runs/` is locked briefly after a replay
- WHEN delete runs
- THEN the same retry applies and the directory no longer exists once the lock is gone

### Requirement: Crash-safe writes

All JSON and script writes MUST use temp file plus rename, and leftover temp files MUST be ignored on listing.

#### Scenario: Orphan temp
- GIVEN `recording.json.tmp` exists beside a valid `recording.json`
- WHEN loading
- THEN the valid file is read unchanged

#### Scenario: Schema version
- GIVEN `recording.json` has an unsupported version
- WHEN loaded
- THEN a descriptive error is returned and the file is not modified

### Requirement: Browser fields in recording schema

`recording.json` MUST carry a browser id and a profile mode (`managed`, `copy-of-real` or `ephemeral`), plus the chosen real-profile directory name for `copy-of-real`. The schema version MUST be bumped or the fields MUST be optional so existing files stay valid.

#### Scenario: Round trip
- GIVEN a recording with `brave`, `copy-of-real`, profile `Profile 2`
- WHEN saved and loaded
- THEN all three values are preserved

### Requirement: Old recordings

A recording lacking browser fields MUST load as browser `bundled` and mode `ephemeral`, without modifying the file.

#### Scenario: Legacy file
- GIVEN a version-1 `recording.json` with no browser fields
- WHEN loaded
- THEN it is valid, reads as `bundled` + `ephemeral`, and the file bytes are unchanged

### Requirement: Invalid browser fields

An unknown profile mode MUST be reported as an invalid recording without failing listing.

#### Scenario: Bad mode
- GIVEN mode `shared`
- WHEN listing
- THEN that entry is reported invalid and valid ones are returned

### Requirement: Browser immutable

The browser and profile mode of an existing recording MUST NOT change through rename or any other operation except an explicit change-browser action.
(Previously: the browser and profile mode MUST NOT change through rename, with no way to change them)

#### Scenario: Rename
- GIVEN a recording with `chrome`
- WHEN renamed
- THEN the browser and mode are unchanged

#### Scenario: Explicit change
- GIVEN a recording with `chrome`
- WHEN the change-browser action selects `brave`
- THEN the browser is `brave`
- AND a later rename leaves it `brave`

### Requirement: Change browser

The library service MUST offer `changeBrowser(slug, choice)` that sets a recording's browser id, profile mode and (for `copy-of-real`) profile directory. It MUST rewrite `recording.json` and regenerate `script.mjs` with temp file plus rename, serialized per slug. Name, slug, start URL, createdAt and events MUST remain unchanged. A missing slug MUST fail without writing.

#### Scenario: Change applied
- GIVEN recording `demo` with `chrome` + `managed`
- WHEN changed to `brave` + `copy-of-real` + `Profile 2`
- THEN a reload returns those three values and identical name, slug and events
- AND `script.mjs` reflects the new browser

#### Scenario: Concurrent change and rename
- GIVEN a change and a rename on the same slug start together
- WHEN both finish
- THEN they ran one after the other and the recording is valid

#### Scenario: Unknown slug
- GIVEN no recording `ghost`
- WHEN `changeBrowser("ghost", choice)` runs
- THEN it fails and nothing is written

### Requirement: Certificate assignment in the recording schema

`recording.json` MAY carry an optional certificate assignment: a certificate id and a list of 1 to 32 https origins. The field MUST be optional so existing files stay valid and the previous parser can ignore it. The assignment MUST hold only the certificate id and origins; it MUST NOT hold the label, CN, password, fingerprint or any key material.

#### Scenario: Round trip
- GIVEN a recording assigned to certificate `c1` with origins `https://a.test` and `https://b.test:8443`
- WHEN saved and loaded
- THEN the id and both origins are preserved in order

#### Scenario: No secrets stored
- GIVEN a recording with an assignment
- WHEN `recording.json` is read as text
- THEN it contains the certificate id and origins and none of the label, CN or fingerprint

#### Scenario: Legacy file
- GIVEN a recording with no assignment field
- WHEN loaded
- THEN it is valid, has no certificate, and the file bytes are unchanged

#### Scenario: Invalid assignment
- GIVEN an assignment whose origins are not an array of strings, is empty, has more than 32 entries, or holds a non-https or non-normalized origin
- WHEN listing
- THEN that entry is reported invalid and valid ones are returned

### Requirement: Assign and unassign certificate

The library service MUST offer ONE operation `assignCertificate(slug, assignment | null)`; a null assignment unassigns. It MUST rewrite `recording.json` and regenerate `script.mjs` with temp file plus rename, serialized per slug. Name, slug, start URL, createdAt, browser fields and events MUST remain unchanged. A missing slug MUST fail without writing. Assigning MUST NOT require the certificate to exist in the vault (the service stores the reference only); callers validate against the vault. Before writing, origins MUST be normalized (scheme and host lowercased, default port dropped, path, query and fragment stripped) and de-duplicated; a non-https origin, an empty list or more than 32 origins MUST fail without writing. Strict origin parsing applies only when reading `recording.json`.

#### Scenario: Assign applied
- GIVEN recording `demo` without a certificate
- WHEN assigned certificate `c1` with origins `https://a.test`
- THEN a reload returns `c1` and `https://a.test` with identical name, slug, browser and events
- AND `script.mjs` reflects the assignment

#### Scenario: Unassign
- GIVEN recording `demo` assigned to `c1`
- WHEN `assignCertificate("demo", null)` runs
- THEN a reload has no certificate and `script.mjs` no longer references one

#### Scenario: Normalization
- GIVEN origins `HTTPS://A.test:443/path?q=1#f` and `https://a.test`
- WHEN assigned
- THEN the stored origins are exactly one entry `https://a.test`

#### Scenario: Count bounds
- GIVEN an empty origins list, and a list of 33 distinct https origins
- WHEN each is assigned
- THEN both fail and nothing is written

#### Scenario: Non-https rejected
- GIVEN origin `http://a.test`
- WHEN assigned
- THEN the operation fails and nothing is written

#### Scenario: Concurrent assign and rename
- GIVEN an assign and a rename on the same slug start together
- WHEN both finish
- THEN they ran one after the other and the recording is valid

#### Scenario: Unknown slug
- GIVEN no recording `ghost`
- WHEN assigning to `ghost`
- THEN it fails and nothing is written

### Requirement: Origins derivation

The system MUST derive default origins from a recording's events: the https origins of the start URL and of the URLs of `goto`, `wait-for-url` and `page-opened` events, in first-seen order and de-duplicated. Non-https URLs and invalid URLs MUST be ignored.

#### Scenario: Derived from events
- GIVEN start URL `https://a.test/x`, a `goto` to `https://b.test/y`, a `page-opened` to `https://a.test/z` and a `goto` to `http://c.test`
- WHEN origins are derived
- THEN the result is `https://a.test`, `https://b.test`

#### Scenario: No https
- GIVEN only `http://` and blank URLs
- WHEN derived
- THEN the result is empty

### Requirement: Assignment preserved across other operations

Rename, change-browser and regeneration MUST preserve the certificate assignment. Deleting a certificate from the vault MUST NOT alter recordings.

#### Scenario: Rename keeps assignment
- GIVEN a recording assigned to `c1`
- WHEN renamed
- THEN the assignment is unchanged

#### Scenario: Change browser keeps assignment
- GIVEN a recording assigned to `c1`
- WHEN its browser is changed
- THEN the assignment is unchanged

### Requirement: Origin merging

The system MUST provide a merge that keeps the user's origins first, then the derived ones, de-duplicated, capped at 32.

#### Scenario: Order and dedupe
- GIVEN user origins `https://a.test` and derived `https://b.test`, `https://a.test`
- WHEN merged
- THEN the result is `https://a.test`, `https://b.test`

#### Scenario: Cap
- GIVEN 30 user origins and 5 distinct derived ones
- WHEN merged
- THEN the result has 32 entries and all 30 user entries come first

### Requirement: Library summaries expose the assignment

The library listing MUST expose each valid recording's certificate id (when assigned) so callers can count how many recordings use a certificate. Invalid recordings MUST NOT be counted.

#### Scenario: Count
- GIVEN three recordings assigned to `c1`, one to `c2` and one invalid file referencing `c1`
- WHEN summaries are listed and counted for `c1`
- THEN the result is 3

### Requirement: Certificate requests in the recording schema

`recording.json` MAY carry an optional `certificateRequests` list of https origins that asked for a client certificate during recording and were not covered by the recording's assignment. The field MUST be optional so existing files stay valid and the previous parser can ignore it, and `schemaVersion` MUST stay 2. It is informational: parsing MUST be lenient and the field MUST NEVER make a recording invalid. A value that is not an array MUST be ignored. Any string that is a valid https URL MUST be normalized to its origin (scheme and host lowercased, default port dropped, path, query and fragment stripped); entries that are not strings, are not https or cannot be parsed MUST be dropped. The normalized origins MUST be de-duplicated in first-seen order, keeping the first 32. When the resulting list is empty the recording MUST be treated as having no requests and the parsed recording MUST NOT carry the key at all, so rewriting a recording without requests never adds the field. The field MUST hold only origins; it MUST NOT hold labels, credentials or any key material.

#### Scenario: Round trip
- GIVEN a recording with `certificateRequests` of `https://a.test` and `https://b.test:8443`
- WHEN saved and loaded
- THEN both origins are preserved in order

#### Scenario: Legacy file
- GIVEN a recording without the field
- WHEN loaded
- THEN it is valid, reports no requests, and the file bytes are unchanged

#### Scenario: Not an array ignored
- GIVEN `certificateRequests` is the string `"https://a.test"`, or the number `3`, or an object
- WHEN listing
- THEN the recording is valid and reports no requests

#### Scenario: Invalid entries dropped
- GIVEN `certificateRequests` is `["https://a.test", 7, "http://b.test", "not a url", "", "https://c.test"]`
- WHEN loaded
- THEN the recording is valid and reports `https://a.test`, `https://c.test`

#### Scenario: Entries normalized and deduplicated
- GIVEN `certificateRequests` is `["HTTPS://A.test:443/x", "https://a.test", "https://b.test"]`
- WHEN loaded
- THEN the requests are `https://a.test`, `https://b.test`

#### Scenario: Capped at 32
- GIVEN `certificateRequests` holds 40 distinct https origins
- WHEN loaded
- THEN the first 32 in order are reported

#### Scenario: Empty after cleaning
- GIVEN `certificateRequests` is `[]` or holds only invalid entries
- WHEN loaded
- THEN the recording is valid and reports no requests

### Requirement: Certificate requests preserved by library operations

Rename, change-browser, assign and unassign certificate, and script regeneration MUST preserve the recording's `certificateRequests` unchanged. Assigning a certificate MUST NOT remove or alter the field. Requested origins MUST NOT be merged into a saved assignment automatically. Library summaries MUST NOT show any marker for requests, and generated scripts MUST be unaffected by the field.

#### Scenario: Rename keeps requests
- GIVEN a recording with `certificateRequests` `["https://c.test"]`
- WHEN renamed
- THEN a reload still reports `https://c.test`

#### Scenario: Change browser keeps requests
- GIVEN a recording with requests
- WHEN its browser is changed
- THEN the requests are unchanged

#### Scenario: Assign keeps requests
- GIVEN a recording with `certificateRequests` `["https://c.test"]` and no assignment
- WHEN it is assigned certificate `c1` with origins `https://a.test`
- THEN the assignment origins are `https://a.test` only and `certificateRequests` is still `["https://c.test"]`

#### Scenario: Unassign keeps requests
- GIVEN a recording with an assignment and requests
- WHEN unassigned
- THEN `certificateRequests` is unchanged

#### Scenario: Script unaffected
- GIVEN two recordings with identical events, one with requests and one without
- WHEN their scripts are generated
- THEN the scripts are byte-identical

### Requirement: Suggested origins for assignment

The system MUST provide a pure computation of the origins to offer when assigning a certificate to a recording. Without a stored assignment, the result MUST be the requested origins first, then the origins derived from the recording's events. With a stored assignment, the result MUST be the stored origins first, then any requested origin not already among them; derived origins MUST NOT be added in that case. The result MUST be de-duplicated and capped at 32, keeping earlier entries.

#### Scenario: No assignment, requests first
- GIVEN no assignment, requests `https://c.test` and derived origins `https://a.test`, `https://c.test`
- WHEN the suggestion is computed
- THEN the result is `https://c.test`, `https://a.test`

#### Scenario: No assignment, no requests
- GIVEN no assignment, no requests and derived origins `https://a.test`
- WHEN computed
- THEN the result is `https://a.test`, as before this feature

#### Scenario: Assignment present
- GIVEN stored origins `https://a.test`, requests `https://c.test`, `https://a.test` and derived origin `https://b.test`
- WHEN computed
- THEN the result is `https://a.test`, `https://c.test`

#### Scenario: Assignment present, no requests
- GIVEN stored origins `https://a.test` and no requests
- WHEN computed
- THEN the result is `https://a.test`

#### Scenario: Cap with requests
- GIVEN no assignment, 30 requested origins and 5 distinct derived ones
- WHEN computed
- THEN the result has 32 entries and all 30 requested origins come first

#### Scenario: Cap with stored origins
- GIVEN 31 stored origins and 3 distinct requested origins
- WHEN computed
- THEN the result has 32 entries, the 31 stored first, then the first requested one

### Requirement: Certificate origin derivation sees every navigated origin

The origins derived from a saved recording MUST include the https origin of every URL a recorded page navigated through, including intermediate hops of a page-initiated navigation chain, each kept as its own `wait-for-url` step because merging happens only within one origin, in first-seen order, de-duplicated, ignoring non-https and invalid URLs. The existing merge rule (user origins first, de-duplicated, capped at 32) is unchanged. How the recording preserves intermediate hops is a design decision; the observable outcome is the derived list.

#### Scenario: Intermediate hops of a login chain
- GIVEN a recording whose page chain was `https://sede.test/icp/acEntrada`, `https://pasarela.clave.test/Proxy2/ServiceProvider`, `https://pasarela-ident.clave.test/IdP2/AuthenticateCitizen`, `https://sede.test/icp/acEntrada`, captured as one `wait-for-url` step per consecutive same-origin run
- WHEN origins are derived from the saved recording
- THEN the result is `https://sede.test`, `https://pasarela.clave.test`, `https://pasarela-ident.clave.test`, in that order

#### Scenario: Cross-origin hop stays its own step
- GIVEN an intermediate hop on a host that the final step's URL does not mention, committed as its own `wait-for-url` step, and an `http:` hop in the same chain
- WHEN origins are derived
- THEN that host's origin is still present and the non-https hop is ignored; a server 302 hop that never committed has no step and no origin

#### Scenario: Recordings without hop data
- GIVEN a recording saved before this change, with only `goto` and `wait-for-url` URLs
- WHEN origins are derived
- THEN the result is the same as before this change

### Requirement: Run folders are not recording data

Library operations that rewrite a recording (change browser, assign or unassign certificate, regeneration) MUST leave `runs/` untouched. Retention of run folders is owned by the `replay-run-log` capability and MUST NOT be performed by the library service.

#### Scenario: Change browser keeps runs
- GIVEN a recording with run folders
- WHEN its browser is changed
- THEN the run folders are unchanged

#### Scenario: Assign keeps runs
- GIVEN a recording with run folders
- WHEN a certificate is assigned or unassigned
- THEN the run folders are unchanged

### Requirement: Exact certificate origins

A certificate origin MUST name one exact host. The engine offers a certificate
by the exact origin of each request, so an origin whose host contains `*` (such
as `https://*.corp.test`) MUST be rejected as `invalid-origin`: by the origins
field of the TUI, by `assignCertificate`, and when reading `recording.json`.

#### Scenario: Wildcard origin typed in the origins field

- GIVEN the origins field holds `https://a.test https://*.corp.test`
- WHEN it is validated
- THEN it is invalid with the error `invalid-origin`, and nothing is saved

#### Scenario: Wildcard origin in a stored assignment

- GIVEN a `recording.json` whose certificate assignment lists
  `https://*.corp.test`
- WHEN the recording is read
- THEN the read fails as an invalid certificate assignment

### Requirement: Save edited steps

The library service MUST offer `openForEdit(folder)` and `saveSteps(opened, steps)`. `openForEdit` MUST read the recording in the Library folder `folder` and return that folder, the file's content as read, unknown keys included, and the parsed recording. `saveSteps` takes what `openForEdit` or the previous `saveSteps` returned and `steps` with the new `events` and `durationMs`. Serialized per folder, it MUST read the file in that same folder again, whatever `slug` the file holds, and refuse, writing nothing, unless its content equals the content opened in every key, keys the loader does not know included, or already equals the recording being saved apart from `updatedAt`, so a save whose `recording.json` landed and whose `script.mjs` did not can be retried. It MUST validate the recording with the new steps with the same parser that loading uses and MUST render the script before writing anything, so an invalid draft or an unsupported step writes nothing. On success it MUST rewrite `recording.json` and the regenerated `script.mjs` in that folder with temp file plus rename, keep every field other than `events`, `durationMs` and `updatedAt` (fields the loader does not read included), and return the folder, the content as written and the recording as written, including its new `updatedAt`.

#### Scenario: Steps saved
- GIVEN recording `golden` with three events
- WHEN `saveSteps` stores two of them and a shorter duration
- THEN a reload returns those two events and that duration with the same name, slug, browser and createdAt
- AND `script.mjs` is regenerated from them

A save whose `recording.json` landed and whose later write failed MUST fail with the committed steps attached, so the editor takes them as its base and keeps the draft unsaved.

#### Scenario: Changed on disk
- GIVEN the editor opened `golden` and then its file was edited by hand
- WHEN `saveSteps` runs with the opened recording
- THEN it fails with a message that the recording changed on disk and nothing is written

#### Scenario: Unknown key edited by hand
- GIVEN the editor opened `golden` and then a key the loader does not know was added to its file
- WHEN `saveSteps` runs with the opened recording
- THEN it fails as changed on disk and the added key is kept

#### Scenario: Folder and slug differ
- GIVEN folder `golden-copy` holds a copy of folder `golden`, slug `golden` included
- WHEN the editor opens `golden-copy` and saves
- THEN only `golden-copy` changes

#### Scenario: Retry after a half-written save
- GIVEN a save wrote `recording.json` and then failed to write `script.mjs`
- WHEN the same steps are saved again from the same opened recording
- THEN the save succeeds and `script.mjs` is regenerated

#### Scenario: Invalid draft
- GIVEN steps with an event that has no `pageId`
- WHEN `saveSteps` runs
- THEN it fails with the loader's message and nothing is written

#### Scenario: Save twice
- GIVEN a successful `saveSteps`
- WHEN a second `saveSteps` runs with what the first one returned
- THEN it succeeds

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
