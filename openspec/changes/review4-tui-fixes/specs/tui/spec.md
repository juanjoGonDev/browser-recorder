# Delta for tui

## MODIFIED Requirements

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

## ADDED Requirements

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
