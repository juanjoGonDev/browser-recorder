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

A certificate-request notice that does not fit beside the Library header, status and one row MUST be shortened to the rows left: the origins are cut first, the advice (importing under Certificates and assigning with `c`) stays. The column header, the status line and the selected row MUST stay visible while the notice shows.

#### Scenario: Three AEAT origins at 40x10
- GIVEN the notice for three `agenciatributaria.gob.es` origins at 40x10
- WHEN the Library renders
- THEN the notice, the column header and a recording row are visible

#### Scenario: Twelve short origins at 80x10
- GIVEN the notice for twelve short origins at 80x10
- WHEN the Library renders
- THEN the notice, the column header and a recording row are visible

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
