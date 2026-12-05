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

After a recording is saved, whether the user stopped it or the browser closed, and the saved recording has `certificateRequests`, the TUI MUST show a notice naming the persisted origins (the ones the save result exposes), in full whenever the frame has room for them. On a frame too small to show every origin beside the Library, the notice MAY cut the origins with `…`, as the requirement "A long certificate notice keeps the library visible" says; it MUST NOT name an origin that was not persisted. The notice MUST say, in English, that these sites asked for a client certificate, that the user should import a certificate under Certificates, and that the user should assign it with `c` in the Library. The notice MUST be dismissible with a key and MUST NOT block returning to the library or the main menu. When there are no requests, nothing extra MUST be shown and the post-save flow MUST be identical to today. A failed save MUST NOT show the notice.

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
- GIVEN the notice is shown
- WHEN a key is pressed
- THEN the notice closes and the library is usable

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

When `fitBody` drops a block, it MUST put back every earlier-dropped block that fits again, highest rank first, so the body is never emptier than needed.

#### Scenario: Tall notice
- GIVEN a header, a status, an 8-row notice and two rows in 7 rows
- WHEN the body is fitted
- THEN the header and the status stay and the notice is gone

### Requirement: A long certificate notice keeps the library visible

A certificate-request notice that does not fit beside the Library header, status and one row MUST be shortened to the rows left: the origins are cut first, the advice (importing under Certificates and assigning with `c`) stays whole. The column header, the status line and the selected row MUST stay visible while the notice shows. When an error is shown as well, the error MUST stay whole and the advice MUST stay whole; the position line, the column header and the other rows give way before either, and the selected row outlives the position line and the column header. The same holds for an empty Library. When the error and the advice together leave no row for the selected row, the selected row goes; when they are taller than the body, the advice goes, because the error is what the user must act on first (for example the six-row vault error at 40x10).

#### Scenario: Three AEAT origins at 40x10
- GIVEN the notice for three `agenciatributaria.gob.es` origins at 40x10
- WHEN the Library renders
- THEN the notice, the column header and a recording row are visible

#### Scenario: Twelve short origins at 80x10
- GIVEN the notice for twelve short origins at 80x10
- WHEN the Library renders
- THEN the notice, the column header and a recording row are visible

#### Scenario: Notice beside a two-row error at 40x10
- GIVEN the notice for `https://secure.test` and the error `Rename failed: the name is already used.` at 40x10
- WHEN the Library renders
- THEN the whole error, `assign it with c in the Library.` and the selected row are visible

#### Scenario: Notice beside the vault error
- GIVEN the notice for `https://secure.test` and the `key-missing` error at 50x10, 60x10, 70x10 and 80x10
- WHEN the Library renders
- THEN `import the certificates again.` and `assign it with c in the Library.` are visible, and from 60 columns the selected row is too

#### Scenario: Empty library with an error and a notice
- GIVEN an empty Library with an error and the notice at 40x10 and at 80x24
- WHEN the Library renders
- THEN the error and `assign it with c in the Library.` are visible

### Requirement: Certificates list fits the frame

The Certificates list MUST fit its body to the frame: an error MUST stay whole, ahead of the column header, the position and the rows, and the selected row MUST outlive the column header. When listing the vault failed, the empty state MUST NOT say "No certificates yet."

#### Scenario: Vault key missing at 40x10
- GIVEN the Certificates screen at 40x10 with the `key-missing` error and no entries
- WHEN the frame renders
- THEN `import the certificates again.` is visible and `No certificates yet.` is not

#### Scenario: Error in browse and rename mode
- GIVEN the same error with two entries, in browse mode and in rename mode
- WHEN the frame renders
- THEN `import the certificates again.` is visible, and the rename field too in rename mode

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

The certificate cell of a Library row MUST grow with the terminal width when there is room. When it must cut, it MUST keep the status marker and the status word, and cut the middle of the label, keeping both its start and its end (a ` (2)` duplicate marker always stays, after the end of the label). Two entries whose statuses differ MUST render differently. Two entries whose labels differ MUST render differently whenever the cell is wide enough to show a character where they differ; the cut keeps the start and the end of the label, so two labels that differ only in the middle may look the same on a narrow cell. The cell never grows beyond the room the name column leaves comfortable.

#### Scenario: Near-identical labels at 80 columns
- GIVEN `JUAN JOSE GARCIA LOPEZ - PERSONAL (2)` expired and `JUAN JOSE GARCIA LOPEZ - PERSONAL` expiring soon
- WHEN the Library renders at 80 and 200 columns
- THEN the two certificate cells differ and the first shows `(2)`

#### Scenario: Duplicates that differ at their end
- GIVEN `JUAN JOSE GARCIA LOPEZ - PERSONAL (2)` and `JUAN JOSE GARCIA LOPEZ - EMPRESA (2)`, both expired
- WHEN the Library renders at 60, 70, 80, 100 and 120 columns
- THEN the two certificate cells differ and both show `(2)`
