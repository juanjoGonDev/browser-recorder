# Delta for tui

## ADDED Requirements

### Requirement: Certificates menu

The main menu MUST offer a "Certificates" entry, placed between "Library" and "Quit", that opens a certificates screen listing each certificate with label, CN, expiry date and a status marker (`valid`, `expiring soon`, `expired`). The screen MUST offer import, rename and delete, show key hints, and return to the main menu on Esc. An empty vault MUST show an empty-state message with the import hint.

#### Scenario: List with status
- GIVEN three certificates that are valid, expiring in 10 days, and expired
- WHEN the screen renders
- THEN each row shows label, CN, expiry and its own status text

#### Scenario: Empty vault
- GIVEN no certificates
- WHEN the screen renders
- THEN an empty-state message with the import hint is shown

#### Scenario: Back
- GIVEN the certificates screen is open
- WHEN Esc is pressed
- THEN the main menu is shown

### Requirement: Import certificate flow

Import MUST be two steps (the TUI modes are `import-source` and `import-label`). Step 1 prompts for the file path (accepting what a terminal pastes on drag-and-drop: quotes removed, backslash escapes unescaped on POSIX, leading `~` expanded) and the masked password, then inspects the file. Step 2 shows a label field PREFILLED with the suggested label (never containing the NIF/DNI) and fully editable; confirming saves. The password field MUST be masked: typed characters MUST render as a fixed mask and the value MUST NOT appear in any rendered frame. Inspection failures MUST be shown inline in step 1, before any label is asked, and step 1 MUST stay open. Label failures (`invalid-label`) MUST be shown inline in step 2 without losing the step 1 result. Esc at any step MUST discard everything. The password MUST be cleared from TUI state when leaving step 1 or cancelling. A success MUST return to the list with the new entry selected.

#### Scenario: Masked password
- GIVEN the password field is focused and `hunter2` is typed
- WHEN the frame is rendered
- THEN the frame contains a mask of the same length and never contains `hunter2`

#### Scenario: Wrong password inline
- GIVEN the vault reports `wrong-password`
- WHEN step 1 is confirmed
- THEN the message is shown inline, the password field is cleared, step 1 remains open and no label was asked

#### Scenario: Duplicate in step 1
- GIVEN the vault reports `duplicate` naming "FNMT personal"
- WHEN step 1 is confirmed
- THEN the inline message names "FNMT personal" and step 2 is not shown

#### Scenario: Suggested label prefilled
- GIVEN an inspection with suggested label `ANA GARCIA LOPEZ`
- WHEN step 2 is shown
- THEN the label field holds `ANA GARCIA LOPEZ`, is editable, and no rendered text contains the NIF/DNI

#### Scenario: Edited label saved
- GIVEN step 2 with the label edited to "Work cert"
- WHEN Enter is pressed
- THEN the certificate is stored as "Work cert"

#### Scenario: Label collision keeps step 1
- GIVEN the vault reports `invalid-label` for a label already in use
- WHEN step 2 is confirmed
- THEN the inline message says the label is invalid or already used, step 2 remains open and the inspection result is kept

#### Scenario: Password cleared after step 1
- GIVEN step 1 succeeded
- WHEN step 2 is shown
- THEN the TUI state holds no password

#### Scenario: Dragged path
- GIVEN the path field receives `'/Users/me/My Certs/id.p12'`
- WHEN step 1 is confirmed
- THEN the inspected path is `/Users/me/My Certs/id.p12`

#### Scenario: Keystore unavailable
- GIVEN the vault reports `keystore-unavailable` with a platform reason
- WHEN step 1 or step 2 is confirmed
- THEN a message explains that reason (no usable OS keystore) and nothing was stored

#### Scenario: Other typed failures
- GIVEN the vault reports any other import failure kind (`not-a-certificate`, `unsupported`, `file-missing`, `file-denied`, `file-too-large` only in step 1; `key-missing` and `vault-unreadable` in step 1 when an existing vault is read for the duplicate check, and in step 2)
- WHEN the step is confirmed
- THEN the inline message is the distinct message for that kind and the step remains open

#### Scenario: Success selects the new entry
- GIVEN an import that succeeds
- WHEN step 2 is confirmed
- THEN the list is shown with the new entry selected

#### Scenario: Cancel in step 1
- GIVEN step 1 is open with text typed
- WHEN Esc is pressed
- THEN the list is shown, nothing was stored and no password remains in state

#### Scenario: Cancel in step 2
- GIVEN step 2 is open
- WHEN Esc is pressed
- THEN the list is shown, nothing was stored and the inspection result is discarded

### Requirement: Rename and delete certificate UX

Rename MUST be available at any time from the certificates list for every status (valid, expiring soon, expired) and whether or not recordings use the certificate, prefilled with the current label, and MUST show label errors inline; it MUST NOT touch recordings. Delete MUST require an explicit confirm prompt defaulting to "no" that states how many recordings use the certificate (counted from valid recordings only). Deleting MUST NOT modify recordings; their assignments are kept and their replays fail with `certificate-missing` until another certificate is assigned.

#### Scenario: Rename expired and used
- GIVEN an expired certificate used by 2 recordings
- WHEN rename is pressed and a new label is confirmed
- THEN the label changes and the recordings are unchanged

#### Scenario: Rename collision inline
- GIVEN another certificate labelled "A"
- WHEN a certificate is renamed to "a"
- THEN an inline error is shown and the rename form stays open

#### Scenario: Confirm shows usage
- GIVEN a certificate used by 2 recordings
- WHEN delete is pressed
- THEN the prompt states that 2 recordings use it and defaults to "no"

#### Scenario: Unused certificate
- GIVEN a certificate used by no recordings
- WHEN delete is pressed
- THEN the prompt names the certificate and defaults to "no", without a usage warning

#### Scenario: Declined
- GIVEN the delete prompt is open
- WHEN Enter is pressed on the default
- THEN the certificate remains

### Requirement: Library certificate action

The library screen MUST bind key `c` to the selected recording's certificate. It MUST open a picker listing "No certificate" plus every stored certificate (label and status) preselected on the current assignment, followed by an editable origins field (origins separated by commas or whitespace, prefilled with the stored origins or, for a recording without an assignment, the origins derived from its events). Enter MUST save through the single `assignCertificate` operation (an assignment, or none to unassign); Esc MUST cancel without changes. Choosing "No certificate" MUST unassign. Each origin MUST be an https URL; a path, query or fragment is stripped rather than rejected, and a non-https or unparsable entry MUST show an inline error. Between 1 and 32 distinct origins MUST remain; an empty origins field with a certificate chosen MUST show an inline error and save nothing. Key hints MUST list `c`. With an empty library `c` MUST do nothing. If the assigned certificate no longer exists in the vault, the picker MUST preselect "No certificate" and flag the stale assignment.

#### Scenario: Assign
- GIVEN a recording without a certificate and one stored certificate
- WHEN `c` is pressed, the certificate is picked and Enter is pressed
- THEN the recording is saved with that certificate and the derived origins

#### Scenario: Edit origins
- GIVEN a recording with an assignment
- WHEN `c` is pressed, the origins text is changed and Enter is pressed
- THEN the stored origins equal the edited list

#### Scenario: Unassign
- GIVEN a recording with an assignment
- WHEN `c` is pressed, "No certificate" is chosen and Enter is pressed
- THEN the recording has no certificate and the library shows none

#### Scenario: Invalid origin
- GIVEN the origins field holds `http://insecure.test` or `not a url`
- WHEN Enter is pressed
- THEN an inline error is shown and nothing is saved

#### Scenario: Paths stripped, separators
- GIVEN the origins field holds `https://a.test/login https://b.test:8443/x?y=1, https://a.test`
- WHEN Enter is pressed
- THEN the stored origins are `https://a.test` and `https://b.test:8443`

#### Scenario: Empty origins
- GIVEN a certificate is chosen and the origins field is empty
- WHEN Enter is pressed
- THEN an inline error is shown and nothing is saved

#### Scenario: Too many origins
- GIVEN 33 distinct https origins
- WHEN Enter is pressed
- THEN an inline error is shown and nothing is saved

#### Scenario: Cancel
- GIVEN the picker is open
- WHEN Esc is pressed
- THEN the recording is unchanged

#### Scenario: Empty library
- GIVEN no recordings
- WHEN `c` is pressed
- THEN nothing happens

#### Scenario: Stale assignment
- GIVEN a recording assigned to a deleted certificate
- WHEN `c` is pressed
- THEN "No certificate" is preselected and the picker states that the previous certificate no longer exists

### Requirement: Certificate shown in the library

The library row of a recording with an assignment MUST show the certificate label and a status marker, joined from one vault listing per library load; if the certificate is missing from the vault or expired, the row MUST show a visible warning marker. When the vault listing fails for any reason, the library MUST still load and every row with an assignment MUST show "certificate status unknown".

#### Scenario: Label shown
- GIVEN a recording assigned to "FNMT personal" (valid)
- WHEN the library renders
- THEN the row shows "FNMT personal"

#### Scenario: Missing or expired
- GIVEN a recording whose certificate was deleted, and another whose certificate is expired
- WHEN the library renders
- THEN both rows show a warning marker

#### Scenario: Status unknown
- GIVEN a vault listing that fails with `vault-unreadable`
- WHEN the library loads
- THEN the library renders, rows without an assignment are unchanged, and rows with an assignment show "certificate status unknown"

### Requirement: Optional certificate when creating a recording

The create form MUST include an optional certificate picker after the browser and profile fields, defaulting to "No certificate". Choosing a certificate MUST add an origins field prefilled from the start URL's https origin (empty when the start URL is blank or not https), editable with the same validation as the library action. Choosing an expired certificate MUST be refused on confirm with an inline message. An empty origins field with a certificate chosen MUST show an inline error and not start recording. Recording MUST start with the chosen certificate and origins. On save, the origins derived from the recorded events MUST be merged after the user's entries, de-duplicated and capped at 32.

#### Scenario: Default none
- GIVEN the create form is shown
- WHEN it is confirmed without touching the certificate picker
- THEN recording starts without a certificate, as before

#### Scenario: Prefilled origins
- GIVEN start URL `https://portal.example.test/login` and a valid certificate chosen
- WHEN the origins field appears
- THEN it holds `https://portal.example.test`

#### Scenario: Expired refused on confirm
- GIVEN an expired certificate
- WHEN it is chosen in the picker and the form is confirmed
- THEN an inline message says it is expired and recording does not start

#### Scenario: Empty origins
- GIVEN a valid certificate chosen and an empty origins field
- WHEN the form is confirmed
- THEN an inline error is shown and recording does not start

#### Scenario: Merge on save
- GIVEN origins `https://a.test` entered and a recorded navigation to `https://b.test`
- WHEN the recording is saved
- THEN the stored origins contain both

### Requirement: Legacy provider relaunch

In TUI mode (no subcommand), before the TUI starts, the process MUST relaunch itself once as a child carrying `--openssl-legacy-provider`, with inherited stdio. The relaunch MUST be skipped when the flag is already in the process's execution arguments or in `NODE_OPTIONS`, or when the guard `BROWSER_RECORDER_LEGACY_PROVIDER=1` is set; the child MUST be started with the guard set and with `DEBUG` and `DEBUG_FILE` removed from its environment. The parent MUST ignore SIGINT (and SIGBREAK on Windows), MUST forward SIGTERM and SIGHUP to the child, and MUST propagate the child's exit code; when the child dies from signal `n` the parent MUST exit `128+n` on POSIX and `1` on Windows. If spawning the child fails, the TUI MUST run in-process; if a certificate recording is later attempted and fails with `legacy-provider-unavailable`, a one-line notice MUST explain it. CLI mode (any subcommand) MUST NEVER relaunch. The relaunch is transparent: no prompt, and no argument or environment value carries a secret.

#### Scenario: Relaunch once at start
- GIVEN a TUI start with no flag in execution arguments or `NODE_OPTIONS` and no guard
- WHEN the process starts (fake spawner)
- THEN exactly one child is spawned with `--openssl-legacy-provider` and the guard set, and its environment has no `DEBUG` or `DEBUG_FILE`

#### Scenario: Skip when flag present
- GIVEN the flag is in the execution arguments, or in `NODE_OPTIONS`
- WHEN the TUI starts
- THEN no child is spawned and the TUI runs in-process

#### Scenario: Skip when guard set
- GIVEN `BROWSER_RECORDER_LEGACY_PROVIDER=1`
- WHEN the TUI starts
- THEN no child is spawned

#### Scenario: Exit code propagated
- GIVEN a relaunched child that exits with code 3
- WHEN the parent observes it
- THEN the parent exits with 3

#### Scenario: Death by signal
- GIVEN a child killed by signal 15
- WHEN the parent observes it
- THEN on POSIX the parent exits 143 and on Windows exits 1

#### Scenario: Signal handling
- GIVEN a running relaunch
- WHEN SIGINT arrives at the parent
- THEN the parent ignores it and does not forward it
- AND when SIGTERM or SIGHUP arrives it is forwarded to the child

#### Scenario: Spawn failure
- GIVEN the spawner fails
- WHEN the TUI starts
- THEN the TUI runs in-process and no error is shown at start

#### Scenario: CLI never relaunches
- GIVEN `browser-recorder replay demo`
- WHEN run
- THEN no relaunch child is spawned

### Requirement: Certificate failure messages

When a replay or recording fails with a certificate error (`certificate-missing`, `certificate-expired`, `vault-unreadable`, `key-missing`, `keystore-unavailable`, `legacy-provider-unavailable`, and for recording `debug-logging-enabled`), the TUI MUST show the secret-free message in a visible message without crashing, and the library MUST remain usable.

#### Scenario: Expired on replay
- GIVEN a recording whose certificate expired
- WHEN replay is started from the library
- THEN a visible message names the certificate label and says it is expired, and no replay starts
