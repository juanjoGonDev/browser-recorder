# Delta for script-library

## MODIFIED Requirements

### Requirement: Storage layout

Each recording MUST live at `recordings/<slug>/recording.json` (metadata and events) and `script.mjs`. The `runs/` entry inside the recording directory MUST be reserved for replay run logs (`runs/<timestamp>/run.json` and its `page-<tab>` evidence files): the library MUST NOT treat it as part of the recording data, and its presence, absence or content MUST NOT make a recording invalid or change its listing. `recordings/` MUST be gitignored.
(Previously: no `runs/` entry)

#### Scenario: Create
- GIVEN name "Login Flow"
- WHEN a recording is created
- THEN directory `recordings/login-flow/` exists with `recording.json` containing name, optional start URL, createdAt

#### Scenario: Runs folder ignored by listing
- GIVEN a valid recording whose directory holds `runs/` with run folders, and another with a corrupt `runs/` entry (a file instead of a folder)
- WHEN listing
- THEN both recordings are returned as valid and unchanged

#### Scenario: Runs not created by the library
- GIVEN a recording that was never replayed
- WHEN it is created, renamed or regenerated
- THEN no `runs/` entry is created by the library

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

## ADDED Requirements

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
