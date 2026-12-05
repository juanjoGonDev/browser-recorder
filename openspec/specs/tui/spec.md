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

The TUI MUST list recordings, navigable by arrow keys, with actions: new, replay, rename, delete, quit, and show key hints.

#### Scenario: Navigate
- GIVEN 3 recordings, selection on the first
- WHEN Down is pressed twice then Up once
- THEN the second is selected; selection does not wrap out of bounds

#### Scenario: Empty library
- GIVEN no recordings
- WHEN the screen renders
- THEN an empty-state message with the "new" hint is shown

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
- THEN the layout fits the new size and long lists scroll with the selection visible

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

Import MUST be two steps (the TUI modes are `import-source` and `import-label`). Step 1 prompts for the file path (accepting what a terminal pastes on drag-and-drop: quotes removed, backslash escapes unescaped on POSIX, leading `~` expanded) and the masked password, then inspects the file. Step 2 shows a label field PREFILLED with the suggested label (never containing the NIF/DNI) and fully editable; confirming saves. The password field MUST be masked: typed characters MUST render as a fixed mask and the value MUST NOT appear in any rendered frame. Inspection failures MUST be shown inline in step 1, before any label is asked, and step 1 MUST stay open. Label failures (`invalid-label`) MUST be shown inline in step 2 without losing the step 1 result. Esc at any step MUST discard everything. The password MUST be cleared from TUI state when leaving step 1 or cancelling. A success MUST return to the list with the new entry selected. Errors raised by a cancelled step MUST NOT outlive it, and the error line, with its recovery instruction, MUST stay fully visible at the minimum supported terminal size (40x10), wrapped over as many rows as it needs; blank spacer lines are dropped before an error line is.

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

- GIVEN the import form at 40x10 with an error that wraps to several lines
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

After a recording is saved, whether the user stopped it or the browser closed, and the saved recording has `certificateRequests`, the TUI MUST show a notice naming exactly the persisted origins (the ones the save result exposes). The notice MUST say, in English, that these sites asked for a client certificate, that the user should import a certificate under Certificates, and that the user should assign it with `c` in the Library. The notice MUST be dismissible with a key and MUST NOT block returning to the library or the main menu. When there are no requests, nothing extra MUST be shown and the post-save flow MUST be identical to today. A failed save MUST NOT show the notice.

#### Scenario: One origin
- GIVEN a recording saved with `certificateRequests` `["https://secure.test"]`
- WHEN the TUI shows the result of the save
- THEN a notice names `https://secure.test` and mentions importing a certificate under Certificates and assigning it with `c` in the Library

#### Scenario: Several origins
- GIVEN requests `https://a.test` and `https://b.test`
- WHEN the notice renders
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
- GIVEN the notice is shown
- WHEN a key is pressed
- THEN the notice closes and the library is usable

#### Scenario: Save failure
- GIVEN a certificate failure and a save that fails
- WHEN the failure is shown
- THEN the failure message is shown and no certificate notice is

### Requirement: Replay result shows the run folder

After a replay ends, whatever the outcome (success, failure, block, cancel), the TUI MUST show the run folder path in the result view when the replay created one, and MUST NOT show it when none exists (for example a certificate fail-fast). The path MUST be selectable text on its own line, never truncated into an ambiguous form for the supported width (it MAY wrap). The TUI MUST NOT show any evidence content. The result view MUST stay dismissible and the library usable.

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

Focus MUST skip the origins field while "No certificate" is chosen, in the library picker as in the new recording form. A late certificate load MUST keep the user's choice. At the minimum supported size the new recording form and the library picker MUST show both the focused field and the error. A long label MUST be truncated before the status and the position are, but MUST keep a minimum readable width: the status is shortened before the label disappears.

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

- GIVEN the new recording form at 40x10 with a certificate chosen and an error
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
MUST be fully visible at 40x10 and 80x10 on the new recording form and on the
import form, whichever field has focus. Vault messages MUST show the user's home
folder as `~`. The relaunch notice MUST replace the legacy-provider message
instead of being appended to it. When the error needs the row, the focused
field's label MAY be dropped; the field line itself MUST stay.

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
