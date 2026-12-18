# Delta for tui

## Requirements

### Requirement: Terminal lifecycle

The TUI MUST use the alternate screen and hidden cursor, and MUST restore the terminal on exit, Ctrl+C, or uncaught error. An interactive TTY MUST be required only when no subcommand is given; the `replay` subcommand MUST work without a TTY.
(Previously: a TTY was required for any start)

#### Scenario: Exit restore
- GIVEN the TUI is running
- WHEN the user quits
- THEN raw mode is off, cursor visible, primary screen restored

#### Scenario: Non-TTY
- GIVEN stdin is not a TTY and no subcommand is given
- WHEN the app starts
- THEN it exits with a message that an interactive terminal is required

#### Scenario: Non-TTY replay
- GIVEN stdin and stdout are not TTYs
- WHEN `replay <name>` runs
- THEN no TTY error occurs and the replay proceeds

### Requirement: Library screen

The TUI MUST list recordings, navigable by arrow keys, with actions: new, replay, edit, rename, delete, quit, and show key hints.

#### Scenario: Navigate
- GIVEN 3 recordings, selection on the first
- WHEN Down is pressed twice then Up once
- THEN the second is selected; selection does not wrap out of bounds

#### Scenario: Empty library
- GIVEN no recordings
- WHEN the screen renders
- THEN an empty-state message with the "new" hint is shown

### Requirement: Library loading state

Opening the Library MUST show `Loading recordings…` until its first listing arrives or fails, and MUST NOT show the empty-state message or its "new" hint meanwhile. The empty state MUST appear only after a listing finished with no recordings. A background refresh of an open Library MUST keep the rows it shows.

#### Scenario: Library opened while the listing is pending
- GIVEN one recording and a listing that has not returned yet
- WHEN the user opens the Library
- THEN `Loading recordings…` is shown and `No recordings yet.` and `Press n to create` are not
- AND once the listing returns, the recording's row is shown and the loading line is gone

### Requirement: Create flow

Creating MUST prompt for name (required), start URL (optional, validated as http/https), browser and profile mode, then start recording. The browser picker MUST list bundled Chromium first, then the detected installed browsers. Mode `copy-of-real` MUST additionally prompt for a profile from `Local State`. The default MUST be bundled Chromium with `managed`; when bundled Chromium is unavailable (its install failed), the default MUST be the first detected installed browser with `managed`.
(Previously: bundled listed last; default was the first detected browser with `managed`)

#### Scenario: Invalid URL
- GIVEN the user enters `ftp://x`
- WHEN confirming
- THEN an inline error is shown and recording does not start

#### Scenario: Empty URL
- GIVEN name "Demo" and empty URL
- WHEN confirmed
- THEN recording starts with a blank page

#### Scenario: Pickers
- GIVEN Brave and Chrome are detected
- WHEN the user picks Brave and `copy-of-real`, then `Profile 2`
- THEN recording starts with those values

#### Scenario: Bundled is the default
- GIVEN Brave and Chrome are detected and bundled Chromium is available
- WHEN the create form opens
- THEN the picker lists bundled Chromium, Brave, Chrome in that order, bundled Chromium is preselected and the profile mode is `managed`

#### Scenario: Installed browser stays selectable
- GIVEN Brave is detected and bundled Chromium is preselected
- WHEN the user moves to Brave and confirms
- THEN recording starts with `brave` and the chosen mode

#### Scenario: Only bundled
- GIVEN no other browser is detected
- WHEN the picker renders
- THEN only bundled Chromium is offered and preselected

#### Scenario: Bundled unavailable
- GIVEN Brave is detected and the bundled install failed so bundled Chromium is not offered
- WHEN the create form opens
- THEN Brave is preselected with `managed`

### Requirement: Rename and delete UX

Rename MUST show collision errors inline; delete MUST require an explicit confirm prompt defaulting to "no".

#### Scenario: Enter on delete prompt
- GIVEN the confirm prompt is open
- WHEN the user presses Enter without choosing
- THEN nothing is deleted

### Requirement: Self-refresh and live timeline

The TUI MUST redraw on state change and on a timer, and MUST show a timeline of events with the current step highlighted during recording and replay.

#### Scenario: Live recording
- GIVEN recording is in progress
- WHEN a new event is captured
- THEN the timeline shows it within one refresh interval with its offset

#### Scenario: Replay highlight
- GIVEN replay emits `::step 2`
- WHEN the screen refreshes
- THEN step 2 is highlighted and earlier steps are marked done

#### Scenario: Resize
- GIVEN the terminal is resized
- WHEN the next frame renders
- THEN the layout fits the new size and long lists scroll with the selection visible in browse mode (outside browse mode the row that the open mode acts on is kept, see "Every fitted body keeps the target of the next key")

### Requirement: Pure rendering

Frame rendering MUST be a pure function of state and size, enabling snapshot tests without a TTY.

#### Scenario: Snapshot
- GIVEN fixed state and 80x24 size
- WHEN rendered twice
- THEN output strings are equal

### Requirement: Lock and fallback messages

The TUI MUST show the profile-lock error and the fallback warning in a visible message without crashing, and MUST warn when copying from a running browser.

#### Scenario: Locked profile
- GIVEN the profile is locked
- WHEN recording is started
- THEN an error message is shown and the library remains usable

#### Scenario: Fallback warning
- GIVEN a replay falls back to bundled Chromium
- WHEN the screen renders
- THEN the warning is visible with the missing browser name

### Requirement: Replay timing toggle

Before starting a replay the TUI MUST offer a key that toggles timing between recorded and human. The default MUST be recorded on every replay (the choice is not remembered). The replay view MUST show the active mode, and key hints MUST list the toggle.

#### Scenario: Toggle
- GIVEN the replay is about to start in recorded mode
- WHEN the toggle key is pressed
- THEN human mode is shown, and pressing again returns to recorded

#### Scenario: Not remembered
- GIVEN a replay was run in human mode
- WHEN the next replay is prepared
- THEN the mode is recorded again

#### Scenario: Mode display
- GIVEN a replay running in human mode
- WHEN the frame renders
- THEN it shows the human mode label

### Requirement: Change browser action

The library screen MUST bind key `b` to change the selected recording's browser. It MUST open the same browser and profile fields as the create form, preselected on the recording's current choice (the first option, which is bundled Chromium when available, if the current browser is no longer detected). Enter MUST save through `changeBrowser`; Esc MUST cancel without changes. Key hints MUST list `b`. With an empty library `b` MUST do nothing.
(Previously: "first option" was the first detected installed browser, with bundled last)

#### Scenario: Preselected and saved
- GIVEN a recording on `chrome` and `brave` detected
- WHEN `b` is pressed, `brave` is picked and Enter is pressed
- THEN the recording is saved with `brave` and the library shows it

#### Scenario: Cancel
- GIVEN the change form is open
- WHEN Esc is pressed
- THEN the recording is unchanged

#### Scenario: Current browser missing
- GIVEN a recording on a browser no longer detected, bundled Chromium available and other browsers detected
- WHEN `b` is pressed
- THEN the first option, bundled Chromium, is preselected

#### Scenario: Current browser missing and bundled unavailable
- GIVEN a recording on a browser no longer detected and bundled Chromium not offered
- WHEN `b` is pressed
- THEN the first detected installed browser is preselected

#### Scenario: Copy-of-real profile
- GIVEN `copy-of-real` is chosen
- WHEN the form is shown
- THEN a profile picker from `Local State` appears, preselected on the current profile when present

#### Scenario: Empty library
- GIVEN no recordings
- WHEN `b` is pressed
- THEN nothing happens

### Requirement: Profile permission message

When a replay or recording fails with `source-unreadable`, the TUI MUST show the platform-aware permission message in a visible message without crashing, and the library MUST remain usable.

#### Scenario: Full Disk Access message
- GIVEN macOS and a `copy-of-real` replay denied by EPERM
- WHEN the replay starts
- THEN the visible message names Full Disk Access and restarting the terminal, not "could not be found"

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

Import MUST be two steps (the TUI modes are `import-source` and `import-label`). Step 1 prompts for the file path (accepting what a terminal pastes on drag-and-drop: quotes removed, backslash escapes unescaped on POSIX, leading `~` expanded) and the masked password, then inspects the file. Step 2 shows a label field PREFILLED with the suggested label (never containing the NIF/DNI) and fully editable; confirming saves. The password field MUST be masked: typed characters MUST render as a fixed mask and the value MUST NOT appear in any rendered frame. Inspection failures MUST be shown inline in step 1, before any label is asked, and step 1 MUST stay open. Label failures (`invalid-label`) MUST be shown inline in step 2 without losing the step 1 result. Esc at any step MUST discard everything. The password MUST be cleared from TUI state when leaving step 1 or cancelling. A success MUST return to the list with the new entry selected. Errors raised by a cancelled step MUST NOT outlive it, and the error line, with its recovery instruction, is wrapped over as many rows as it needs and stays whole at the minimum supported terminal size (40x10) whenever the body has room for it; when the required blocks alone are taller than the body it is cut after its first rows, at least one, and its last kept row ends with `…` (see "Every fitted body keeps the target of the next key"); blank spacer lines are dropped before an error line is.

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

#### Scenario: Esc clears the error

- GIVEN a failed import step or a refused certificate picker save
- WHEN the user presses Esc
- THEN the screen MUST show no error

#### Scenario: Error visible on a short terminal

- GIVEN the import form at the minimum supported size with an error
- WHEN the frame renders
- THEN the error text MUST be present in the frame

#### Scenario: Wrapped error visible at 40x10

- GIVEN the import form at 40x10 with an error that wraps to several lines and fits the body
- WHEN the frame renders
- THEN every line of the error MUST be present in the frame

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

The library screen MUST bind key `c` to the selected recording's certificate. It MUST open a picker listing "No certificate" plus every stored certificate (label and status) preselected on the current assignment, followed by an editable origins field (origins separated by commas or whitespace). The field MUST be prefilled from the recording's suggested origins: for a recording without an assignment, the requested origins first, then the origins derived from its events; for a recording with an assignment, the stored origins, then any requested origin not already among them. The prefill MUST be de-duplicated and capped at 32 origins. Requested origins MUST NOT be saved unless the user confirms them with Enter. Enter MUST save through the single `assignCertificate` operation (an assignment, or none to unassign); Esc MUST cancel without changes. Choosing "No certificate" MUST unassign. Each origin MUST be an https URL; a path, query or fragment is stripped rather than rejected, and a non-https or unparsable entry MUST show an inline error. Between 1 and 32 distinct origins MUST remain; an empty origins field with a certificate chosen MUST show an inline error and save nothing. Key hints MUST list `c`. With an empty library `c` MUST do nothing. If the assigned certificate no longer exists in the vault, the picker MUST preselect "No certificate" and flag the stale assignment.

(Previously: the field was prefilled with the stored origins or, without an assignment, only the derived origins.)

#### Scenario: Assign
- GIVEN a recording without a certificate and without requests, and one stored certificate
- WHEN `c` is pressed, the certificate is picked and Enter is pressed
- THEN the recording is saved with that certificate and the derived origins

#### Scenario: Prefill with requests, no assignment
- GIVEN a recording without an assignment, requests `https://c.test` and derived origins `https://a.test`
- WHEN `c` is pressed
- THEN the origins field holds `https://c.test`, `https://a.test` in that order

#### Scenario: Prefill with assignment and requests
- GIVEN a recording assigned with origins `https://a.test` and requests `https://c.test`, `https://a.test`
- WHEN `c` is pressed
- THEN the origins field holds `https://a.test`, `https://c.test` in that order

#### Scenario: Prefill with assignment, no requests
- GIVEN a recording assigned with origins `https://a.test` and no requests
- WHEN `c` is pressed
- THEN the origins field holds `https://a.test`

#### Scenario: Requests not saved without confirmation
- GIVEN a recording with requests and no assignment
- WHEN `c` is pressed and then Esc
- THEN the recording is unchanged

#### Scenario: Confirmed requests saved
- GIVEN a recording without an assignment, requests `https://c.test` and a certificate picked
- WHEN Enter is pressed with the prefilled origins untouched
- THEN the stored origins include `https://c.test`

#### Scenario: Edit origins
- GIVEN a recording with an assignment
- WHEN `c` is pressed, the origins text is changed and Enter is pressed
- THEN the stored origins equal the edited list

#### Scenario: Prefill cap
- GIVEN a recording without an assignment, 30 requested and 5 distinct derived origins
- WHEN `c` is pressed
- THEN the field holds 32 origins and the 30 requested come first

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

The library row of a recording with an assignment MUST show the certificate label and a status marker, joined from one vault listing per library load; if the certificate is missing from the vault or expired, the row MUST show a visible warning marker. When the vault listing fails for any reason, the library MUST still load and every row with an assignment MUST show "certificate status unknown". Certificate requests MUST NOT add any marker or text to a library row.

(Previously: no statement about certificate requests.)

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

#### Scenario: Requests show no marker
- GIVEN two recordings with identical names and assignments, one with `certificateRequests` and one without
- WHEN the library renders
- THEN both rows render identically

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

In TUI mode (no subcommand), before the TUI starts, the process MUST relaunch itself once as a child carrying `--openssl-legacy-provider`, with inherited stdio. The relaunch MUST be skipped when the flag is already in the process's execution arguments or in `NODE_OPTIONS`, or when the guard `BROWSER_RECORDER_LEGACY_PROVIDER=1` is set; the child MUST be started with the guard set and with `DEBUG` and `DEBUG_FILE` removed from its environment, matched case-insensitively. The parent MUST ignore SIGINT (and SIGBREAK on Windows), MUST forward SIGTERM and SIGHUP to the child, and MUST propagate the child's exit code; when the child dies from signal `n` the parent MUST exit `128+n` on POSIX and `1` on Windows. If spawning the child fails, the TUI MUST run in-process; if a certificate recording is later attempted and fails with `legacy-provider-unavailable`, a one-line notice MUST explain it. The relaunch MUST also be skipped when the Node build does not use OpenSSL 3 or later (or does not report it), because older builds reject `--openssl-legacy-provider` and need no provider. The same gate MUST apply to every other spawn that passes the flag: the certificate inspector and a certificate replay MUST NOT carry it on such a build. CLI mode (any subcommand) MUST NEVER relaunch. The relaunch is transparent: no prompt, and no argument or environment value carries a secret.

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

#### Scenario: Old OpenSSL
- GIVEN Node reports OpenSSL `1.1.1w`
- WHEN the TUI starts, a certificate is inspected or a certificate replay spawns
- THEN no spawn carries `--openssl-legacy-provider`

#### Scenario: Lowercase debug variable
- GIVEN an environment holding `debug` and `Debug_File`
- WHEN the TUI restarts itself
- THEN the child environment holds neither

### Requirement: Certificate failure messages

When a replay or recording fails with a certificate error (`certificate-missing`, `certificate-expired`, `vault-unreadable`, `key-missing`, `keystore-unavailable`, `legacy-provider-unavailable`, and for recording `debug-logging-enabled`), the TUI MUST show the secret-free message in a visible message without crashing, and the library MUST remain usable.

#### Scenario: Expired on replay
- GIVEN a recording whose certificate expired
- WHEN replay is started from the library
- THEN a visible message names the certificate label and says it is expired, and no replay starts

### Requirement: Certificate request notice after recording

After a recording is saved, whether the user stopped it or the browser closed, and the saved recording has `certificateRequests`, the TUI MUST show a notice naming the persisted origins (the ones the save result exposes), in full whenever the frame has room for them. On a frame too small to show every origin beside the Library, the notice MAY cut the origins with `…`, as the requirement "A long certificate notice keeps the library visible" says; it MUST NOT name an origin that was not persisted. The notice MUST say, in English, that these sites asked for a client certificate, that the user should import a certificate under Certificates, and that the user should assign it with `c` in the Library. The notice MUST be dismissible with a key and MUST NOT block returning to the library or the main menu. A key closes the notice only after a frame has actually drawn it; a notice that no frame has drawn stays until one does, even when a key leaves the Library first: the next time the Library is drawn it shows the notice. When there are no requests, nothing extra MUST be shown and the post-save flow MUST be identical to today. A failed save MUST NOT show the notice.

#### Scenario: One origin
- GIVEN a recording saved with `certificateRequests` `["https://secure.test"]`
- WHEN the TUI shows the result of the save
- THEN a notice names `https://secure.test` and mentions importing a certificate under Certificates and assigning it with `c` in the Library

#### Scenario: Several origins
- GIVEN requests `https://a.test` and `https://b.test`
- WHEN the notice renders on a frame with room for both
- THEN both origins are listed, in that order

#### Scenario: No requests
- GIVEN a recording saved without `certificateRequests`
- WHEN the TUI shows the result of the save
- THEN no certificate notice is shown and the screen equals the one shown before this feature

#### Scenario: Browser closed by the user
- GIVEN a certificate failure and then the browser window closed
- WHEN the recording is saved
- THEN the notice is shown

#### Scenario: Covered origins not listed
- GIVEN a recording with certificate `c1` for `https://a.test` whose only failure was for `https://a.test`
- WHEN the save completes
- THEN no notice is shown

#### Scenario: Dismiss
- GIVEN the notice is shown, a frame has drawn it
- WHEN a key is pressed
- THEN the notice closes and the library is usable

#### Scenario: Notice not drawn yet
- GIVEN a notice that the last frame did not draw because the frame was too small
- WHEN a key is pressed, including a key that leaves the Library (Escape, `n`, Enter, `p`, `t`)
- THEN the notice is kept, and the next Library frame that draws it makes it dismissible

#### Scenario: Save failure
- GIVEN a certificate failure and a save that fails
- WHEN the failure is shown
- THEN the failure message is shown and no certificate notice is

### Requirement: Replay result shows the run folder

After a replay ends, whatever the outcome (success, failure, block, cancel), the TUI MUST show the run folder path in the result view when the replay created one, and MUST NOT show it when none exists (for example a certificate fail-fast). The path MUST be selectable text on its own line, never truncated into an ambiguous form for the supported width (it MAY wrap). When the failure and the whole path do not both fit, the failure rows MUST stay, and the path MUST be shortened at its start (the run folder name is kept) or, when even that does not fit, left out. The TUI MUST NOT show any evidence content. The result view MUST stay dismissible and the library usable.

#### Scenario: Success shows the folder
- GIVEN a replay that succeeded and created `recordings/demo/runs/<timestamp>`
- WHEN the result is shown
- THEN the view shows that absolute path

#### Scenario: Failure shows the folder
- GIVEN a failed replay
- WHEN the result is shown
- THEN the failure message and the folder path are both visible

#### Scenario: No folder, no line
- GIVEN a replay that failed with `certificate-expired`
- WHEN the message is shown
- THEN no run folder line is present

#### Scenario: Pure rendering
- GIVEN a fixed state with a run folder and 80x24 size
- WHEN rendered twice
- THEN the output strings are equal

### Requirement: Block message in the TUI

When a replay is blocked, the TUI MUST show a visible message naming the step, the vendor (or that the vendor is unknown), the HTTP status and the support ID when known, then the run folder path. The message MUST be secret-free, contain no URL query, fragment or credentials, and the library MUST remain usable.

#### Scenario: F5 block
- GIVEN a replay blocked by F5 with status 200 and ID `123456789012345`
- WHEN the result is shown
- THEN the message names F5, status 200 and the ID, and shows the run folder

#### Scenario: Unknown vendor
- GIVEN a replay blocked by HTTP 403 with no signature
- WHEN the result is shown
- THEN the message says the site answered 403 with no known vendor, and shows the folder

#### Scenario: Library stays usable
- GIVEN the block message is displayed
- WHEN a key dismisses it
- THEN the library is shown and navigable

#### Scenario: No sensitive text
- GIVEN a block at `https://a.test/p?token=abc` after a secret fill
- WHEN the frame renders
- THEN the frame contains neither `token=abc` nor the fill value

### Requirement: Certificate picker

Focus MUST skip the origins field while "No certificate" is chosen, in the library picker as in the new recording form. A late certificate load MUST keep the user's choice. At the minimum supported size the new recording form and the library picker MUST show the focused field and the error: the whole error when it fits, otherwise cut after its first rows with a last kept row that ends with `…` (see "Every fitted body keeps the target of the next key"). A long label MUST be truncated before the status and the position are, but MUST keep a minimum readable width: the status is shortened before the label disappears.

#### Scenario: Tab with no certificate

- GIVEN the library picker on "No certificate"
- WHEN the user presses Tab
- THEN focus MUST stay on the certificate field

#### Scenario: Late load keeps the choice

- GIVEN the user chose a certificate in the new recording form
- WHEN a second certificate list arrives
- THEN the chosen certificate MUST remain chosen

#### Scenario: Expiring certificate at 50 columns

- GIVEN a certificate that expires soon is chosen at 50 columns
- WHEN the picker renders
- THEN the start of its label MUST be present

#### Scenario: New recording error at the minimum size

- GIVEN the new recording form at 40x10 with a certificate chosen and an error that fits the body
- WHEN the frame renders
- THEN the focused field and the whole error MUST be present

#### Scenario: Longest certificate error at the minimum size

- GIVEN the new recording form at 40x10 with a certificate chosen and the DEBUG refusal, an error of several rows next to a focused text field
- WHEN the frame renders
- THEN the focused field and every word of the refusal, including `Unset DEBUG and start browser-recorder again.`, MUST be present

### Requirement: Narrow layouts

Library rows MUST keep recording names readable between 40 and 56 columns, and
the Certificates list MUST keep the ` (2)` suffix of duplicate labels at 80x24.

#### Scenario: Narrow library

- GIVEN a recording with a certificate at 50 columns
- WHEN the library renders
- THEN the recording name MUST be readable

### Requirement: Real vault errors fit the minimum size

Every error text that `describeVaultFailure` and the relaunch notice can produce
MUST be visible at 40x10 and 80x10 on the new recording form and on the import
form, whichever field has focus: the reason and the recovery instruction MUST
always be whole. A typed path that a `file-missing` or `file-denied` message
quotes MAY be cut with `…` when it is longer than the frame can show (about 160
characters at 40x10), because the reason comes before it. Vault messages MUST
show the user's home folder as `~`. The relaunch notice MUST replace the
legacy-provider message instead of being appended to it. When the error needs
the row, the focused field's label MAY be dropped; the field line itself MUST
stay.

#### Scenario: Legacy-provider error on the new recording form
- GIVEN the new recording form at 40x10 with the legacy-provider error for a certificate
- WHEN the frame renders with focus on any field
- THEN the whole error, including `Re-export it with AES-256.`, MUST be present

#### Scenario: Vault key missing on a macOS home folder
- GIVEN the import form at 40x10 with the `key-missing` error for a vault under `/Users/<name>/Library/Application Support`
- WHEN the frame renders with focus on the password
- THEN `import the certificates again.` MUST be present

#### Scenario: Relaunch notice replaces the legacy text
- GIVEN a failed relaunch and the legacy-provider failure
- WHEN the message is built
- THEN it is the notice alone and does not contain the legacy-provider sentence

### Requirement: Form blocks stay or go together

A form body that is too tall MUST drop whole blocks: a field label never remains
without its field. The focused field MUST stay; its label MAY be dropped only
when the block marks a compact form and the error still needs the row.

#### Scenario: Orphan label
- GIVEN the new recording form at 40x10 with focus on the URL and the certificate-expired error
- WHEN the frame renders
- THEN no `Name` label is shown without its field

### Requirement: Failure rows win over the run folder

On a failed replay at 40x10 and 80x10, every failure row MUST be visible, whatever the run folder path and the number of warnings. The run folder MUST be shown whole while it fits, then shortened at its start, then dropped, always before any failure row.

#### Scenario: Global install path at 40x10
- GIVEN a failed replay at 40x10 whose run folder is under a global `node_modules` folder, with a two-row failure
- WHEN the frame renders
- THEN both failure rows and the run folder name are visible

#### Scenario: One warning at 80x10
- GIVEN a failed replay at 80x10 with one warning and a two-row failure
- WHEN the frame renders
- THEN both failure rows are visible

### Requirement: Dropping a block never worsens the body

When `fitBody` gives up a block, or a fuller form of it, it MUST put back, highest rank first, every block or fuller form given up earlier that fits again in the rows left, blank spacers excepted, so the body is never emptier than needed.

#### Scenario: Tall notice
- GIVEN a header, a status, an 8-row notice and two rows in 7 rows
- WHEN the body is fitted
- THEN the header and the status stay and the notice is gone

#### Scenario: Fuller form put back
- GIVEN a 6-row notice whose origins give way to forms of 4 and 3 rows, and a 5-row block that ranks above the origins and below the advice
- WHEN the body is fitted in 9 rows, then in 6 rows
- THEN in 9 rows the 5-row block stays beside the 4-row form; in 6 rows the 5-row block goes and the whole notice is put back

### Requirement: A long certificate notice keeps the library visible

A certificate-request notice MUST take part in fitting the Library body through ranked forms, and the fullest form that fits the rows really left MUST be shown:

1. the whole notice;
2. the origins cut with `…`, keeping as many origin characters as the rows hold, then the whole advice;
3. the advice alone, after a `…`;
4. one line that points to Certificates: the longest of `A site asked for a client certificate: see Certificates.`, `Certificate requested: see Certificates.` and `Cert requested: see Certificates.` that fits the width.

"The advice is kept" means the advice in one of these forms: forms 1 to 3 carry the whole advice (`asked for a client certificate. Import one under Certificates, then assign it with c in the Library.`) and form 4 points to Certificates. In browse mode the selected row MUST stay visible, as the requirement "Self-refresh and live timeline" says ("long lists scroll with the selection visible"). Content gives way in this order: the other recording rows, the origins (forms 2 and 3), the column header, the position, then the advice shrinks to form 4. The notice is not drawn only when the required blocks (the selected row, the error and a status line that holds it) leave no row for form 4, for example the six-row vault error and the selected row at 40x10; it then stays until a frame draws it, and a key closes it only after that. An error MUST stay whole unless the required blocks alone are taller than the body (see "Every fitted body keeps the target of the next key"). In an empty Library, "No recordings yet." and its hint MUST stay whenever they fit beside the error, and the notice takes the fullest form that fits around them, or is not drawn when none fits. When listing the recordings failed, the empty Library MUST NOT say "No recordings yet." nor show its hint; the error and the notice take its place.

#### Scenario: Three AEAT origins at 40x10
- GIVEN the notice for three `agenciatributaria.gob.es` origins at 40x10
- WHEN the Library renders
- THEN the notice, the column header and a recording row are visible

#### Scenario: Twelve short origins at 80x10
- GIVEN the notice for twelve short origins at 80x10
- WHEN the Library renders
- THEN the notice, the column header and a recording row are visible

#### Scenario: Notice beside a two-row error
- GIVEN the notice for `https://secure.test` and the error `Rename failed: the name is already used.` at 40x10, 41x10, 42x10 and 45x10
- WHEN the Library renders
- THEN the whole error, `assign it with c in the Library.` and the selected row are visible, and at 40x10 so is `https://secure.test`

#### Scenario: Notice beside the vault error
- GIVEN the notice for `https://secure.test` and the `key-missing` error at 40x10, 50x10, 60x10, 70x10 and 80x10
- WHEN the Library renders
- THEN the whole error and the selected row are visible at every size; from 60 columns `assign it with c in the Library.` is too, at 50x10 `Certificate requested: see Certificates.` is, and at 40x10 the notice is not drawn

#### Scenario: Empty library with an error and a notice
- GIVEN an empty Library with an error and the notice at 40x10 and at 80x24
- WHEN the Library renders
- THEN the error and `assign it with c in the Library.` are visible

#### Scenario: Empty library keeps its hint beside a long notice
- GIVEN an empty Library at 40x10 with the notice for three `agenciatributaria.gob.es` origins
- WHEN the Library renders
- THEN `No recordings yet.`, `Press n to create` and `assign it with c in the Library.` are visible

#### Scenario: Failed listing is not an empty library
- GIVEN the listing of the recordings failed after a save and a notice for `https://secure.test`, at 40x10
- WHEN the Library renders
- THEN the error and the notice are visible and `No recordings yet.` is not

#### Scenario: Twelve origins beside a one-row error in an empty library
- GIVEN an empty Library at 40x10 with the error `Could not read the recordings.` and the notice for twelve origins
- WHEN the Library renders
- THEN `No recordings yet.`, the whole error and `assign it with c in the Library.` are visible

### Requirement: Certificates list fits the frame

The Certificates list MUST fit its body to the frame. What the next key acts on is required: the selected row in browse mode, the rename field in rename mode and the whole delete question with its `[y/N]` in delete mode, where the label is wrapped whole and, only when the rows run out, cut by display width with `…` (no space before it) so `[y/N]` stays; that cut comes before any cut of an error, so an error that fits beside the cut question stays whole. An error MUST stay whole, ahead of the column header, the position and the other rows, unless the required blocks alone are taller than the body; then it keeps its first rows, at least one, and the last kept row ends with `…`. Outside browse mode the selected row outlives the column header. When listing the vault failed, the empty state MUST NOT say "No certificates yet."

#### Scenario: Vault key missing at 40x10
- GIVEN the Certificates screen at 40x10 with the `key-missing` error and no entries
- WHEN the frame renders
- THEN `import the certificates again.` is visible and `No certificates yet.` is not

#### Scenario: Error in browse and rename mode
- GIVEN the same error with two entries, in browse mode and in rename mode
- WHEN the frame renders
- THEN `import the certificates again.` is visible, and the rename field too in rename mode

#### Scenario: Error taller than the body
- GIVEN two entries at 40x10 and an error taller than the body, in browse mode and in delete mode
- WHEN the frame renders
- THEN the selected row is visible in browse mode, the whole delete question in delete mode, and the error ends with `…` inside the body

#### Scenario: Double-width label in the delete question
- GIVEN a certificate whose 59-character label is double-width (Japanese) in delete mode at 40x10 and 41x10, with and without an error
- WHEN the frame renders
- THEN the body is not taller than the frame, the label ends with `…` and `[y/N]` is visible

#### Scenario: Selected row outlives the header outside browse mode
- GIVEN two entries at 40x10 in rename mode with a five-row error
- WHEN the frame renders
- THEN the selected row is visible and the column header is not

#### Scenario: Long error on an empty list
- GIVEN no entries at 40x10 and an error taller than the body
- WHEN the frame renders
- THEN the start of the error is visible and its last shown row ends with `…`

### Requirement: Expiring-soon caution keeps its day count

A caution wider than the screen MUST keep its end, where the day count is, and cut its middle instead.

#### Scenario: Long label at 80x24
- GIVEN a replay screen at 80x24 with the caution for a 55-character label that expires in 5 days
- WHEN the frame renders
- THEN `5 days` is visible

#### Scenario: Short label at 40x10
- GIVEN the same caution for `FNMT personal` at 40x10
- WHEN the frame renders
- THEN `5 days` is visible

### Requirement: File failures lead with the reason

`file-denied` MUST begin with the reason and `file-missing` MUST name its reason before the path; both MUST show a path under the home folder as `~`. At 40x10 on the import form the reason MUST be visible for a 126-character path.

#### Scenario: Permission denied on a long iCloud path
- GIVEN the import form at 40x10 with `file-denied` for a 126-character path under the home folder
- WHEN the frame renders
- THEN `Permission denied` and `~/Library/Mobile` are visible

#### Scenario: Path outside the home folder
- GIVEN `file-missing` for `/mnt/usb/cert.p12`
- WHEN the message is built
- THEN the path is shown unchanged

### Requirement: Library certificate cell keeps what tells certificates apart

The certificate cell of a Library row MUST grow with the terminal width when there is room, and never beyond the room the name column leaves comfortable. When it must cut, it MUST keep the status marker, the status word and a ` (n)` duplicate marker whole. A label longer than the `w` cells left for it (after the duplicate marker, `w` of at least 3) MUST show exactly its first `ceil((w - 1) / 2)` cells, one `…` and its last `floor((w - 1) / 2)` cells. So two cut labels render differently exactly when they differ within those kept cells, and two labels that differ only between them render the same. Two entries whose statuses differ MUST render differently.

#### Scenario: Near-identical labels at 80 columns
- GIVEN `JUAN JOSE GARCIA LOPEZ - PERSONAL (2)` expired and `JUAN JOSE GARCIA LOPEZ - PERSONAL` expiring soon
- WHEN the Library renders at 80 and 200 columns
- THEN the two certificate cells differ and the first shows `(2)`

#### Scenario: Duplicates that differ at their end
- GIVEN `JUAN JOSE GARCIA LOPEZ - PERSONAL (2)` and `JUAN JOSE GARCIA LOPEZ - EMPRESA (2)`, both expired
- WHEN the Library renders at 60, 70, 80, 100 and 120 columns
- THEN the two certificate cells differ and both show `(2)`

#### Scenario: Exact cut
- GIVEN 3000 pairs of one-cell labels from a fixed seed, each longer than `w`, for `w` from 3 to 32
- WHEN each label is cut to `w` cells
- THEN two cut labels differ exactly when their first `ceil((w - 1) / 2)` or their last `floor((w - 1) / 2)` characters differ

### Requirement: Every fitted body keeps the target of the next key

Every body fitted to the frame (the Library, the empty Library, the Certificates list and the two forms) MUST hold these rules at every size from 40x10 up:

- **Target visible.** What the next key acts on MUST be visible: the selected row in browse mode, the rename field in rename mode (its edited end and its cursor, never only its `Rename: ` prefix), the whole delete question with its `[y/N]` in delete mode, every Library picker field whose value Enter saves (focused or not), and the focused form field. In the Library delete question a long recording name is cut with `…` so `[y/N]` stays. In the rename field the position text gives way first, then the start of a value too long for the row is cut with a leading `…`, so the edited end and the cursor stay visible, and with the cursor left of the end the character before it stays visible too (Library and Certificates).
- **No overflow.** The body MUST NOT be taller than the frame. When the required blocks alone are taller, the error (the lowest-value required text) is cut after its first rows, at least one, and the last kept row ends with a visible `…`. The target of the key is never cut.
- **Nothing dropped that fits.** A block that was dropped or shortened MUST be shown, or shown fuller, whenever the rows left free can hold it; blank spacers excepted.

#### Scenario: Selected row beside an error and a notice
- GIVEN the Library at 40x10 with the error `EACCES: permission denied, scandir '/Users/ana/browser-recorder/recordings'` and the notice for `https://secure.test`
- WHEN the Library renders
- THEN `❯ Checkout AEAT` and the whole error are visible

#### Scenario: Error taller than the body
- GIVEN the Library at 40x10 with a 255-character rename error that quotes two paths, in browse mode and in rename mode
- WHEN the Library renders
- THEN the selected row (browse) or the rename field (rename) is visible, the error starts with `✖ EPERM` and its last shown row ends with `…`

#### Scenario: Picker fields that Enter saves
- GIVEN the change-browser picker focused on the browser and the assign-certificate picker focused on the origins, each beside a one-row error at 40x10
- WHEN the Library renders
- THEN the profile field and the certificate field are visible

#### Scenario: Picker question
- GIVEN the change-browser picker at 60x10 beside a three-sentence error
- WHEN the Library renders
- THEN `Browser for "Checkout AEAT"` is visible ahead of the selected row

#### Scenario: Picker note against the question
- GIVEN the assign-certificate picker with its note (`The assigned certificate is no longer in the vault.`) at 60x10, with no error and then beside a twelve-sentence error
- WHEN the Library renders
- THEN without the error both are visible; beside it the question naming the recording is visible and the note is not

#### Scenario: Row that rename and delete act on
- GIVEN the Library at 40x10 in rename and in delete mode with a five-row error
- WHEN the Library renders
- THEN the selected row is visible and the column header is not

#### Scenario: Rename field keeps its end and cursor
- GIVEN the Library and the Certificates list in rename mode at 40x10 and, for the Library, at 100x10, with a value that does not fit beside the position text
- WHEN the frame renders
- THEN the cursor and the last characters of the value are visible, the position text is not beside them when it would clip them, and a cut start begins with `…`

#### Scenario: Delete question with a long name
- GIVEN a recording with a 78-character name in delete mode at 40x10
- WHEN the Library renders
- THEN `Delete "Presentación` and `…"? [y/N]` are visible

#### Scenario: Form error taller than the body
- GIVEN the import form focused on the password and the new recording form focused on the URL, at 40x10, with a permission error that quotes a 300-character path
- WHEN the frame renders
- THEN the focused field line is visible and the last body row of the error ends with `…`

#### Scenario: Seeded frames
- GIVEN 2000 Library and 800 Certificates frames from a fixed seed, 40 to 200 columns by 10 to 40 rows, with errors of one to nine rows, zero to twelve notice origins, an empty list, rename with short, long and double-width values, delete with short, long and double-width labels, and each picker focus
- WHEN each frame renders
- THEN every rule of this requirement holds, and the empty Library keeps its message and hint whenever they fit

### Requirement: Recording keys and hints

To start over or to continue where it was, the owner first pauses the recording. While recording, the screen MUST offer these keys: `p` pauses, `s` stops and saves, `x` asks to discard; `r` MUST NOT be available. While paused, the screen MUST offer: `p` continues (resume), `r` starts over (asks to restart), `s` stops and saves, `x` asks to discard. With a pending alert or confirm, `p` MUST remain available to pause or continue in either state. With a pending prompt, `Ctrl+P` MUST pause or continue without inserting text. With any pending dialog, `s` and `x` MUST NOT stop or discard until it is answered (a prompt takes them as text), as "Resume leaves a pending dialog open" defines. The key hints line MUST list the keys of the current state (`p`, `s`, `x` while recording; `p`, `r`, `s`, `x` while paused; `r`, `x` after a failed restart, plus `s` when the old browser did not close and its capture was kept) with the label of `p` reading `pause` while recording and `continue` while paused, and the paused labels of `s` and `x` shortened to `save` and `drop` so all four fit, and MUST fit the minimum supported width (40 columns) without dropping `s` and `x`. While the recording is stopping, `p`, `r`, `s` and `x` MUST be disabled: the keys do nothing and no second stop or restart starts. While a confirm is open (restart or discard) the other recording keys MUST be ignored until it is answered. While the restart is relaunching, `p`, `r`, `s` and `x` MUST be disabled until it ends in success or failure.

#### Scenario: Hints while recording
- GIVEN a recording that is running
- WHEN the screen renders at 80x24 and at 40x10
- THEN the hints show `p`, `s` and `x` (no `r`), and `p` reads `pause`

#### Scenario: Hints while paused
- GIVEN a paused recording
- WHEN the screen renders
- THEN the hints show `p` reading `continue`, `r` reading `start over`, `s` and `x`

#### Scenario: Keys map while recording
- GIVEN a running recording
- WHEN `p`, `r`, `s` and `x` are pressed in turn
- THEN they request pause, nothing (`r` is not available), stop and discard confirm

#### Scenario: Keys map while paused
- GIVEN a paused recording
- WHEN `p`, `r`, `s` and `x` are pressed in turn
- THEN they request resume, restart confirm, stop and discard confirm

#### Scenario: Pause while a non-prompt dialog is pending
- GIVEN a recording with an alert or confirm pending
- WHEN `p` is pressed while recording or paused
- THEN capture toggles pause without answering the dialog

#### Scenario: Pause while a prompt is pending
- GIVEN a recording with a prompt pending
- WHEN `Ctrl+P` is pressed while recording or paused
- THEN capture toggles pause without changing the prompt text

#### Scenario: Keys disabled while stopping
- GIVEN a stop in progress
- WHEN `p`, `r`, `s` and `x` are pressed
- THEN nothing is requested

#### Scenario: Keys disabled while relaunching
- GIVEN a restart in progress
- WHEN `p`, `r`, `s` and `x` are pressed
- THEN nothing is requested

#### Scenario: Pure rendering
- GIVEN a fixed recording state at 80x24
- WHEN rendered twice
- THEN the output strings are equal

### Requirement: Pause banner and frozen clock

While the recording is paused the screen MUST show a `PAUSED` banner, and the elapsed clock MUST stay frozen at the value it had when the pause began and MUST NOT advance on later frames. After resume, the pause adjustment MUST use the resume transition's observed time when its update is applied, not an earlier rendered clock tick; the banner MUST be gone and the clock MUST continue from the frozen value without counting the pause. The banner MUST stay visible at the minimum supported size.

#### Scenario: Banner and frozen clock
- GIVEN a recording paused at 00:05
- WHEN frames render 30 s later
- THEN every frame shows `PAUSED` and `00:05`

#### Scenario: Resume continues the clock
- GIVEN a recording paused at 00:05 for 30 s that is then resumed
- WHEN 2 s pass and a frame renders
- THEN the banner is gone and the clock shows about `00:07`

#### Scenario: Resume update uses its transition time
- GIVEN a paused recording whose latest rendered clock tick is older than the resume transition
- WHEN the resume update arrives after asynchronous signal draining
- THEN the full paused interval is excluded and the elapsed clock does not permanently gain the stale-tick delay

#### Scenario: Banner at the minimum size
- GIVEN a paused recording at 40x10
- WHEN the frame renders
- THEN `PAUSED` is visible

### Requirement: Restart confirm

While paused, `r` MUST open a confirm line that names the consequence in English (the captured events are discarded and the recording starts again with the same setup) and asks `[y/N]`. The full prompt MUST explicitly state both that events are discarded and that the same setup is kept. `y` MUST start the restart; `n`, Return or Escape MUST cancel with nothing changed: events, clock and pause state stay as they were. Any other key MUST be ignored and the confirm stays open, exactly like the discard confirm. The full confirm MUST fit 40x10 when its row budget allows it; if warning rows would otherwise remove every confirmation row, the TUI MUST compact only enough warning rows to preserve the confirmation. When all warnings and the confirmation fit, all warnings MUST remain visible. If only one banner row remains, a concise prompt that still names restart and discarded events MUST keep `[y/N]` visible.

#### Scenario: Confirm shown
- GIVEN a paused recording
- WHEN `r` is pressed
- THEN the confirm line is shown with `[y/N]` and nothing is relaunched

#### Scenario: Full confirm names the same setup
- GIVEN a paused recording with enough banner rows
- WHEN the restart confirmation renders
- THEN it says the restart keeps the same setup and discards captured events

#### Scenario: Confirm yes
- GIVEN the restart confirm is open
- WHEN `y` is pressed
- THEN one restart is requested

#### Scenario: Confirm cancel
- GIVEN the restart confirm is open
- WHEN `n`, Return or Escape is pressed
- THEN no restart is requested, the confirm closes and the events, clock and pause state are unchanged

#### Scenario: Confirm ignores other keys
- GIVEN the restart confirm is open
- WHEN a key other than `y`, `n`, Return or Escape is pressed
- THEN nothing happens and the confirm stays open

#### Scenario: Confirm at the minimum size
- GIVEN the restart confirm at 40x10
- WHEN the frame renders
- THEN the whole confirm with `[y/N]` is visible

#### Scenario: Confirm with warnings and one banner row
- GIVEN a 40x10 frame with multiple warnings and one banner row left for the confirm
- WHEN the frame renders
- THEN a concise restart/discard prompt and `[y/N]` remain visible

#### Scenario: Confirm while paused
- GIVEN a paused recording
- WHEN `r` is pressed and then `n`
- THEN the recording is still paused and the clock is still frozen

#### Scenario: Restart is not offered while recording
- GIVEN a running recording that is not paused
- WHEN `r` is pressed
- THEN no confirm opens and nothing is requested

### Requirement: Restart progress and failure on screen

While a restart relaunches the browser the screen MUST say so and show an empty timeline. The old capture's crash notice MUST be cleared when the fresh reset state is published, even if the empty-draft save fails. If the reset save fails, the failure message MUST indicate that restart did not persist the reset; the last successful draft may still be on disk. On success the screen stays, with an empty timeline unless the replacement capture has already published new events, the clock restarted, the recording running unpaused and no old crash message. Events, a pending dialog, or a crash notice already published by the replacement capture MUST remain visible when restart completion arrives. While the restart relaunches or after it failed, the elapsed clock shows 0. On failure the screen MUST stay on the recording view, the header MUST NOT claim `REC` or `PAUSED` while no browser is running, and the screen MUST show the failure message in English (whole when it fits, cut after its first rows with a last row that ends with `…` when it does not, like every fitted body) with the hints for the recovery: `r` retries the restart without a confirm and `x` discards. An optional `Could not start over:` prefix MUST be shown only when the complete prefixed message fits the available banner rows; otherwise omit the prefix before cutting or compacting the error. Banner sizing and rendering MUST use the same prefix choice. When the old browser did not close, its capture is retained: the screen MUST list its events again, offer `s` (hint `s save`) to stop and save them, and MUST NOT suggest that an empty recording will be saved. After any failure past the reset `s` is not offered (Ctrl+C still saves the empty recording). Nothing but the message from the failure is shown: no secrets, no certificate password, no profile path of the real profile other than what the existing profile messages already show.

#### Scenario: Restart in progress
- GIVEN the restart confirmed
- WHEN the relaunch is not finished
- THEN the screen shows a restarting message and no timeline rows

#### Scenario: Restart succeeded
- GIVEN the relaunch finishes
- WHEN the next frame renders
- THEN the timeline is empty unless new capture events were already published, the clock is near `00:00`, and no `PAUSED` or old crash message is shown

#### Scenario: Replacement capture updates before completion
- GIVEN the replacement browser publishes events, a pending dialog, or a crash notice while attaching
- WHEN restart completion arrives
- THEN the new capture state remains visible and the old timeline stays cleared

#### Scenario: Reset state published before an empty-save failure
- GIVEN a crashed recording whose empty restart snapshot cannot be saved
- WHEN restart fails
- THEN the failure screen does not restore the old crash notice

#### Scenario: Restart failed
- GIVEN the relaunch failed with a locked profile
- WHEN the frame renders
- THEN the failure status and message, plus the hints for `r` and `x`, are visible and the screen is still the recording screen

#### Scenario: Retry from the failure
- GIVEN the failure screen
- WHEN `r` is pressed
- THEN one new restart is requested without a confirm

#### Scenario: Discard from the failure
- GIVEN the failure screen
- WHEN `x` and then `y` are pressed
- THEN the recording is discarded and the library is shown

#### Scenario: Failure at the minimum size
- GIVEN a restart failure at 40x10
- WHEN the frame renders
- THEN the start of the message and the hints for `r` and `x` are visible and the body is not taller than the frame

#### Scenario: Failure takes the row reserved for an empty timeline
- GIVEN an empty timeline, warnings and a failure message that use every available banner row
- WHEN the screen renders
- THEN the failure remains visible, the empty-timeline placeholder is omitted if needed, and the body stays within the frame

### Requirement: Page crash message

When the recording reports that a page crashed, the screen MUST show a message in English that says a page crashed and gives state-correct recovery keys: while recording, pause (`p`) then restart (`r`), or stop and save (`s`); while paused, restart (`r`) or stop and save (`s`), never describe `p` as pause because it resumes. With a pending dialog, the notice MUST show the usable pause/restart key and explain that the dialog must be answered before saving; a paused prompt uses `Ctrl+R` for restart. When only one banner row remains and no confirmation or failure takes priority, the crash notice MUST use a compact one-row form with the same state-correct keys instead of disappearing. Confirmation and restart-failure content MUST take priority over the crash notice. A restart-failure message MUST keep every row visible at 40x10 when it fits; the empty-timeline placeholder MUST yield and excess header warnings MUST be compacted only as much as needed. The crash message MUST stay until the next restart, stop or discard, and capture on the other pages continues. The recording MUST NOT leave the screen because of it.

#### Scenario: Crash message
- GIVEN a recording with a crash notice
- WHEN the frame renders
- THEN the message names the crash and suggests pausing to start over or stopping and saving (`s`)

#### Scenario: Message stays
- GIVEN a crash message on screen
- WHEN new events arrive on another page
- THEN the message is still shown and the events are listed

#### Scenario: Message cleared by a restart
- GIVEN a crash message on screen
- WHEN the restart succeeds
- THEN the message is no longer shown

#### Scenario: Crash message at the minimum size
- GIVEN a crash notice at 40x10
- WHEN the frame renders
- THEN the message and the key hints are visible

#### Scenario: Paused crash message
- GIVEN a paused recording with a crash notice
- WHEN the frame renders
- THEN the message suggests restart (`r`) or stop and save (`s`), and does not say `p` pauses

#### Scenario: Compact crash notice with one banner row
- GIVEN a crash notice and warnings leave one banner row with no confirmation or failure
- WHEN the frame renders
- THEN a compact crash notice remains visible and the body fits the frame

#### Scenario: Four warnings and a fitting restart failure
- GIVEN four profile/certificate warnings, an empty timeline and a multi-line restart failure that fits at 40x10 when warnings are compacted
- WHEN the frame renders
- THEN the full failure is visible, the body fits, and warnings are compacted only as needed

### Requirement: Recording dialog updates preserve input

An unrelated recording update MUST NOT replace an unchanged pending dialog's view identity or reset text already entered in its prompt. A genuinely new dialog MUST initialize the prompt from its default value.

#### Scenario: Unrelated update while answering a prompt
- GIVEN a prompt dialog with text already entered
- WHEN a crash notice or timeline update arrives without changing the dialog
- THEN the entered text remains unchanged

### Requirement: Resume leaves a pending dialog open

While a JavaScript dialog is pending, the TUI MUST allow pausing and resuming without answering it. Use `p` for a non-prompt dialog and `Ctrl+P` for a prompt in either state. The prompt key MUST be distinct from accept/dismiss and from prompt text entry. Resuming MUST leave the pending dialog and typed prompt text intact.

While paused with a pending dialog, restart MUST remain reachable without consuming prompt input: use `r` for a non-prompt and `Ctrl+R` for a prompt. Save and discard shortcuts are intentionally unavailable until a pending dialog is answered; README MUST document this exception. The exception does not cover a failed restart: its keys (`r` retry, `x` discard, and `s` save when the old capture was retained) stay active over a pending dialog.

#### Scenario: Resume with a pending prompt
- GIVEN a paused recording with a pending prompt and typed answer
- WHEN the user resumes with `Ctrl+P`
- THEN capture resumes while the dialog and typed answer remain open

#### Scenario: Resume with a pending non-prompt dialog
- GIVEN a paused recording with a pending alert or confirm dialog
- WHEN the user resumes with `p`
- THEN capture resumes while accept and dismiss remain available

#### Scenario: Restart with a pending prompt
- GIVEN a paused recording with a pending prompt and typed answer
- WHEN the user restarts with `Ctrl+R`
- THEN restart is requested without changing the prompt answer

#### Scenario: Restart with a pending non-prompt dialog
- GIVEN a paused recording with a pending alert or confirm dialog
- WHEN the user restarts with `r`
- THEN restart is requested while accept and dismiss remain available

### Requirement: Crash notice fits with dialogs and warnings

When a crash notice has priority over the current recording state, its banner budget MUST account for rows already used by a pending dialog. With a dialog pending, the notice MUST name the usable recovery key and explain that the dialog must be answered before saving. Warning compaction MUST reserve enough space for at least one compact crash-notice row, and the final framed screen MUST keep the notice visible without exceeding its allocated height.

#### Scenario: Crash notice with dialog and warnings
- GIVEN a crashed recording with a pending prompt and enough warnings to fill the frame
- WHEN the 40x10 frame renders
- THEN the prompt and a compact crash notice remain visible and the body stays within the frame

### Requirement: Restart does not leave the recording screen

Starting, succeeding or failing a restart MUST NOT navigate to the library or any other screen, MUST NOT ask for the certificate password or open the vault, and MUST NOT show the recording form again. Only the end of the run (stop, discard or the browser closing) leaves the recording screen as today.

#### Scenario: Stay on the screen
- GIVEN a recording with a certificate
- WHEN the restart is confirmed and succeeds
- THEN the screen mode is still recording and no password prompt was shown

#### Scenario: Stop after a restart
- GIVEN a recording that restarted
- WHEN `s` is pressed
- THEN the recording is saved and the library is shown as before

### Requirement: Recording editor screen

Pressing `e` on a readable recording in the Library MUST open an editor screen on a draft of its steps. An unreadable entry MUST NOT open the editor. Each step row MUST show its 1-based number, its kind, its tab, its offset from the session start, its navigation effect and a terminal-safe summary. When the frame is narrow, the offset column MUST give way first and the tab column second; the selected row MUST always be shown. A line under the list MUST describe the selected step: number, tab, offset, the pause before it and its navigation effect in words. The value of a sensitive fill MUST NOT be rendered, neither in a row nor in an edit field. A draft with no steps MUST say so and MUST offer `u` only when there is a change to undo.

#### Scenario: Open from the Library
- GIVEN the Library with a readable recording selected
- WHEN the user presses `e`
- THEN the editor shows every step of that recording and the title names it

#### Scenario: Password masked
- GIVEN a recording with a sensitive fill whose value is `hunter2`
- WHEN the editor renders at any size
- THEN `hunter2` appears nowhere in the frame

#### Scenario: Narrow frame
- GIVEN the editor at 40x10
- WHEN it renders
- THEN the selected row and the key hints are shown and no line is wider than the frame

#### Scenario: Opened without steps
- GIVEN a recording with no steps
- WHEN the editor opens it
- THEN it says there are no steps and does not offer undo

### Requirement: Navigation effect of each step

The navigation column MUST name, for each step: `loads` for a `goto`, `reloads` for a `reload`, `back` and `forward` for history steps, `new tab` for an opened page, or `no opener` in a warning style for a tab an action opens when no earlier step can open it (see "Editor keeps tabs in order"), `closes tab` for a closed page, `navigates` for an acting step whose navigation a later `wait-for-url` waits for, and `after #N` for a `wait-for-url`, where N is the latest earlier step on the same tab that arms a navigation wait in the generated script. A `wait-for-url` with no such step MUST be shown as `no trigger` in a warning style. Other steps show nothing.

#### Scenario: Click then wait
- GIVEN step 2 clicks a link on tab 1 and step 3 is a `wait-for-url` on tab 1
- WHEN the editor renders
- THEN step 2 shows `navigates` and step 3 shows `after #2`

#### Scenario: Passive steps do not trigger
- GIVEN a click, a hover and then a `wait-for-url` on the same tab
- WHEN the editor renders
- THEN the `wait-for-url` shows `after` the click, not the hover

#### Scenario: Reload is visible
- GIVEN a `reload` step
- WHEN the editor renders
- THEN its navigation column shows `reloads`

### Requirement: Editor operations

The editor MUST change only its in-memory draft until the user saves. It MUST offer: `d` delete the selected step; `m` then Up and Down to move the selected step, Enter, Esc or `m` to drop it; `e` edit the text of a fill or the URL of a `goto` or `wait-for-url`; `p` edit the pause before the step in seconds; `u` undo the last change (the hint is hidden while there is no history). A whole move, from `m` to the drop, MUST be one change for undo. Undo MUST keep at least the last 100 changes. A URL MUST be an http or https URL. A pause MUST be a number of seconds from 0 to 3600 with at most three decimals, written with `.` or `,`. A sensitive fill MUST start its edit field empty, MUST show it masked and MUST refuse an empty value. An invalid edit MUST keep the field open with an inline error and MUST leave the draft unchanged. Pressing `e` on a step without text or URL MUST say that only its pause can be edited.

#### Scenario: Delete and undo
- GIVEN a draft with steps A, B, C and B selected
- WHEN the user presses `d` and then `u`
- THEN the draft is A, C after `d` and A, B, C after `u`

#### Scenario: Move as one change
- GIVEN steps A, B, C with C selected
- WHEN the user presses `m`, Up twice, Enter, then `u`
- THEN the draft was C, A, B after Enter and is A, B, C after `u`

#### Scenario: Invalid URL
- GIVEN a `goto` step in its edit field
- WHEN the user enters `ftp://example.com` and presses Enter
- THEN an inline error is shown, the field stays open and the draft keeps the old URL

#### Scenario: Step without a value
- GIVEN a click selected
- WHEN the user presses `e`
- THEN an inline message says only its pause can be edited

#### Scenario: Password edit
- GIVEN a sensitive fill selected
- WHEN the user presses `e`
- THEN the field is empty and masked, and Enter on an empty field is refused

### Requirement: Editor timing rules

The pause before a step MUST be its offset minus the previous step's offset, or its offset for the first step, and never less than 0. Deleting a step MUST keep the offset of every other step, so the next step's pause grows by the deleted pause, and MUST keep the duration. Moving a step one place MUST swap it with its neighbour so that each of the two keeps its own pause; every other step MUST keep its offset and the duration MUST stay. Editing the pause of a step MUST shift that step and every later step by the difference and the duration by the same amount, never below the last offset. Editing text or a URL MUST NOT change any offset. Offsets the draft gets from these operations MUST be non-decreasing when the opened offsets were.

#### Scenario: Delete keeps offsets
- GIVEN offsets 0, 1000, 3000 and duration 4000
- WHEN the step at 1000 is deleted
- THEN the offsets are 0, 3000 and the duration is 4000

#### Scenario: Move keeps pauses
- GIVEN offsets 1000, 1500, 4000 (pauses 1000, 500, 2500)
- WHEN the third step moves up one place
- THEN the offsets are 1000, 3500, 4000 and the moved step keeps its pause of 2500

#### Scenario: Pause shifts what follows
- GIVEN offsets 0, 1000, 3000 and duration 4000
- WHEN the pause of the second step is set to 2.5 s
- THEN the offsets are 0, 2500, 4500 and the duration is 5500

### Requirement: Editor keeps tabs in order

An operation MUST be refused, with an inline error naming the step and tab, when it would make a step run on a tab before the step that opens it, on a tab no step opens, or after the step that closes it, or when a tab an action opens, which the script waits for as the next new tab, would have no acting step before it on its opener tab, unless the opened draft already had such a problem. Follow-up and passive steps are skipped when looking for that acting step, and a `goto`, `reload`, history step or tab step cannot open a tab. The first tab exists before any step and needs no opening step.

#### Scenario: Step above the tab that it uses
- GIVEN step 3 opens tab 2 and step 4 clicks on tab 2
- WHEN the user moves step 4 above step 3
- THEN the move is refused and the draft is unchanged

#### Scenario: Deleting a used tab
- GIVEN step 3 opens tab 2 and step 4 clicks on tab 2
- WHEN the user deletes step 3
- THEN the delete is refused and the draft is unchanged

#### Scenario: Popup without its click
- GIVEN step 1 loads a page, step 2 clicks on tab 1, step 3 is the tab that click opens and step 4 reloads that tab
- WHEN the user moves step 3 above step 2, or deletes step 2
- THEN the operation is refused and the draft is unchanged

### Requirement: Editor save and discard

`s` MUST save the draft through the library service and keep the editor open with a `Saved.` notice; a failed save MUST keep the draft and show the reason inline. With no changes, `s` MUST write nothing and say so. Esc with unsaved changes MUST ask `Discard unsaved changes? [y/N]`; only `y` returns to the Library without writing. Esc without unsaved changes MUST return to the Library at once. Undoing every change MUST count as no unsaved changes.

#### Scenario: Save
- GIVEN a draft with a deleted step
- WHEN the user presses `s`
- THEN the library service receives the opened recording and the edited steps, and `Saved.` is shown

#### Scenario: Discard declined
- GIVEN unsaved changes
- WHEN the user presses Esc and then `n`
- THEN the editor stays open with the draft unchanged

#### Scenario: Discard confirmed
- GIVEN unsaved changes
- WHEN the user presses Esc and then `y`
- THEN the Library is shown and nothing was saved

### Requirement: Pasted text only types

The TUI MUST turn on bracketed paste while it holds the terminal and turn it off when it restores the terminal. Between the paste markers only typing into the focused field MUST take effect: a pasted newline MUST NOT apply or submit a field and pasted letters MUST NOT run commands. A terminal without bracketed paste delivers a paste as plain keys.

#### Scenario: Newline in a paste
- GIVEN the editor's pause field is open and empty
- WHEN `3`, a newline and `0` are pasted
- THEN the field stays open, and Enter then sets a pause of 30 s

#### Scenario: Paste outside a field
- GIVEN the editor is browsing its steps
- WHEN `dds` is pasted
- THEN no step is deleted and nothing is saved

### Requirement: MCP screen

The main menu MUST offer "MCP" before "Quit". The MCP screen MUST list the
known clients with their status (pending, allowed, revoked) and their read,
replay and edit grants, the most recent activity entries, and the keys to
change them. `r` and `p` MUST toggle the read and replay grants of the selected
client and allow it. `e` MUST turn the edit grant off at once, and MUST turn it
on only after a y/n question that says the client will read every step,
typed text included but passwords and sensitive inputs hidden, and, with
Replay, run recordings up to a step to look at the page. `x` MUST revoke the
client (status revoked, every grant off); `f` MUST ask y/n before forgetting
it; `c` MUST show the connect instructions; Esc MUST leave a mode, then return
to the main menu. The screen MUST reload its data while it is shown, so a
client that just connected appears as pending. The client rows and key hints
MUST fit 80 columns.
(Previously: read and replay grants only.)

#### Scenario: Grant a pending client
- GIVEN a pending client selected on the MCP screen
- WHEN the user presses `r`
- THEN the client shows as allowed with read on, replay off and edit off

#### Scenario: Edit asks first
- GIVEN an allowed client with edit off
- WHEN the user presses `e` and then `n`
- THEN edit stays off
- AND pressing `e` then `y` turns it on, and pressing `e` again turns it off without a question

#### Scenario: Revoke
- GIVEN an allowed client with every grant
- WHEN the user presses `x`
- THEN it shows as revoked with every grant off

#### Scenario: Forget asks first
- GIVEN a selected client
- WHEN the user presses `f` and then `n`
- THEN the client is still listed
- AND pressing `f` then `y` removes it

#### Scenario: Connect instructions
- GIVEN the MCP screen
- WHEN the user presses `c`
- THEN the screen shows the `claude mcp add` command and the JSON entry, both built from this installation's Node and entry paths

#### Scenario: No clients yet
- GIVEN no client ever connected
- WHEN the MCP screen opens
- THEN it says so and points to `c` for the connect instructions

### Requirement: Run-inputs prompt

Replaying from the Library a recording that declares inputs MUST first show a form with one row per input in declaration order: its name, type, description, value field and a hint with its default and bounds. Fields MUST be prefilled with the value used last in this TUI session, else the default written in the input grammar (`+1` for a relative date, with the resolved day beside it); a sensitive field MUST start empty and show one bullet per character. Up, Down and Tab MUST move between fields, Left and Right MUST cycle booleans and options, Enter MUST start the replay when every value resolves and otherwise move to the first invalid field with its message, and Esc MUST go back without replaying. Values MUST be remembered per recording for the TUI session only, sensitive values never, and nothing MUST be written to disk. A recording without inputs MUST replay at once as before.

#### Scenario: Prompt with defaults
- GIVEN a recording with `from` (date, default `+1`) and `people` (number, default 1)
- WHEN the user presses `p` on it in the Library
- THEN the prompt shows `+1` with the resolved day and `1`, and Enter starts the replay with them

#### Scenario: Invalid value
- GIVEN the prompt with `people` max 8
- WHEN the user types 9 and presses Enter
- THEN no replay starts and the cursor is on `people` with the bound in the message

#### Scenario: Sensitive input
- GIVEN a required sensitive input `pin`
- WHEN the prompt opens again after a replay in the same session
- THEN the `pin` field is empty and masked

### Requirement: Inputs panel

In the editor, `n` MUST open a panel listing the recording's inputs (name, type, required or default, bounds) with `a` add, `e` or Enter edit, `d` delete and Esc back to the steps. The input form MUST adapt its fields to the type: name, type, required, default, min and max, length bounds and options for strings, integer for numbers, sensitive for strings, description. Deleting or renaming an input that a step references MUST be refused with a message naming those steps. Every applied form MUST pass the library's validation before it changes the draft; a refused one MUST keep the form open with the validation message. Undo MUST revert panel changes.

#### Scenario: Add a date input
- GIVEN an editor with no inputs
- WHEN the user presses `n`, `a`, types `from`, picks `date`, sets default `+1` and applies
- THEN the panel lists `from date default +1` and the draft is unsaved

#### Scenario: Delete a used input
- GIVEN an input `from` referenced by step 4
- WHEN the user presses `d` on it
- THEN it is refused with `Input from is used by step 4.`

### Requirement: Value bindings

`b` on a fill MUST open a binding form that cycles its source between literal text, an input of a compatible type (with format and language for a date input) and a template; `b` on a goto MUST edit its URL as literal or template. Rows MUST show a bound value by its source (`← {from|dd/MM/yyyy}`). The condition form MUST accept `{name}` in a value field for an input of the matching type, and MUST offer the checks `input is true` and `some`, whose target names the candidates and whose clause fields are the candidate check.

#### Scenario: Bind a date field
- GIVEN a fill of `15/01/2027` into "Date" and an input `from`
- WHEN the user presses `b`, picks input `from` and format `dd/MM/yyyy`, applies and saves
- THEN the saved fill's value is `{ kind: 'input', name: 'from', format: 'dd/MM/yyyy' }`

### Requirement: Editing pick-first and repeat

`f` on a click or a fill MUST replace it with a `pick-first` on the same target with `nth` null, the same action, and a check that is "date on or after" the first date input when one exists, else "enabled"; offsets MUST NOT change. `e` on a `pick-first` MUST open a form for its locator (kind and text), read source, check, operator, value, formats, action, window and "if none". `l` MUST wrap the selected step and its follow-ups into a `repeat` whose `until` is "visible" on the target of the next step with a target, with 12 iterations and "fail" when exhausted; `e` on a `repeat` MUST open the condition form with its maximum iterations and "if exhausted" above the clauses; `x` MUST unwrap it; `d` on a non-empty repeat MUST ask first; `m` MUST move steps into and out of its body one slot at a time and MUST refuse a step kind a body cannot hold. Wrap, unwrap and moves MUST NOT change offsets. Rows MUST show `repeat ≤12 until …` with its body indented and `pick-first … → click`. Recordings holding these steps MUST be fully editable, and the key hints MUST fit 80 columns.

#### Scenario: Turn a slot click into pick-first
- GIVEN a click on the slot "Fri 15 Jan 10:30" and a date input `from`
- WHEN the user presses `f`
- THEN the row reads as a pick-first on the slot locator where the date is on or after `{from}`, then click

#### Scenario: Wrap next month in a repeat
- GIVEN a click on "Next month" followed by a click on a slot
- WHEN the user presses `l` on the first click
- THEN a repeat holds the "Next month" click and waits until the slot target is visible, at most 12 times

#### Scenario: Refused move into a body
- GIVEN a `page-opened` step after a repeat
- WHEN the user moves it up into the repeat's body
- THEN the move is refused with the reason

### Requirement: Recording changes view

On the MCP screen, `h` MUST open the Changes view: the history entries of every recording, newest first, each with its time, client, recording, tool (`update`, `undo`, `restore`) and the number of changed steps, at most 200 entries. Enter MUST show the entry's note and diff lines, cut to the screen with the number of lines left out; `r` MUST ask y/n and then restore the version before that entry, saying that the current version stays in the history; Esc MUST go back to the list and then to the MCP screen. Every text MUST be sanitized and rows MUST fit 80 columns. A restore that fails (the lock times out, the entry is damaged) MUST show the reason and change nothing. When the editor has the restored recording open, its next save MUST be refused as changed on disk.

#### Scenario: See who changed what
- GIVEN `claude-code` updated `book-dentist` five minutes ago
- WHEN the owner opens the Changes view
- THEN the first row shows the time, `claude-code`, `book-dentist`, `update` and the number of changed steps

#### Scenario: Restore asks first
- GIVEN an entry selected in the Changes view
- WHEN the owner presses `r` and then `n`
- THEN nothing changes
- AND pressing `r` then `y` restores the version before that entry and adds a `restore` entry

#### Scenario: No changes yet
- GIVEN no recording was ever changed over MCP
- WHEN the Changes view opens
- THEN it says so

### Requirement: Replay asks for a dialog answer

While a replay waits for a dialog answer the replay screen MUST show the dialog type and text (sanitized, wrapped) and keys: `a` accept, `d` dismiss, `c` cancel for an alert, confirm or beforeunload dialog; for a prompt a text field starting at the default value with Enter to accept, Esc to dismiss and Ctrl+C to cancel the replay. The answer MUST go to the script; an update that does not change the pending dialog MUST NOT reset typed text.

#### Scenario: Confirm during a replay
- GIVEN a replay waiting for a confirm
- WHEN the owner presses `d`
- THEN the dialog is dismissed and the replay goes on

### Requirement: Editor asks for a missing dialog answer before saving

Saving a draft that holds a dialog step with no answer MUST open an answer mode on the first such step, showing its type and text: `a` accept, `d` dismiss, for a prompt a text field starting at the default value, Enter to accept and Ctrl+D to dismiss without a text. Esc MUST cancel the save and change nothing. After an answer the next unanswered dialog MUST be asked, then the draft MUST be saved. The answer MUST be one undo step.

#### Scenario: Save with an unanswered dialog
- GIVEN a draft with a dialog step whose action is null
- WHEN the owner saves and answers `a`
- THEN the step is accepted and the draft is saved

### Requirement: Dialog text in step descriptions

A dialog step MUST be described by its type and sanitized text, then its answer or `no answer`, in the timeline, the editor, the command line and the run log.

#### Scenario: Description
- GIVEN a confirm "Delete?" that was dismissed
- WHEN the step is described
- THEN it reads `confirm "Delete?" → dismiss`
