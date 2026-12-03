# Delta for script-library

## ADDED Requirements

### Requirement: Storage layout

Each recording MUST live at `recordings/<slug>/recording.json` (metadata and events) and `script.mjs`. `recordings/` MUST be gitignored.

#### Scenario: Create
- GIVEN name "Login Flow"
- WHEN a recording is created
- THEN directory `recordings/login-flow/` exists with `recording.json` containing name, optional start URL, createdAt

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

Rename MUST update the name and move the directory to the new slug atomically, and MUST refuse if the target slug exists.

#### Scenario: Collision
- GIVEN `a` and `b` exist
- WHEN `a` is renamed to "B"
- THEN rename fails with a conflict error and both remain unchanged

#### Scenario: Same slug
- GIVEN `my-test` is renamed to "My Test!"
- WHEN slugs match
- THEN only the display name changes

### Requirement: Delete

Delete MUST remove the whole directory only after explicit confirmation.

#### Scenario: Declined
- GIVEN the user is asked to confirm
- WHEN the user answers no or presses Esc
- THEN nothing is deleted

#### Scenario: Confirmed
- GIVEN confirmation is given
- WHEN delete runs
- THEN the directory no longer exists

#### Scenario: Windows file locks on delete
- GIVEN a replay's browser has just exited and still holds a file under the recording directory, so deleting it fails with EBUSY or EPERM for a moment
- WHEN delete runs
- THEN the deletion is retried (up to 10 retries, 100 ms linear backoff) and the directory no longer exists once the lock is gone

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
