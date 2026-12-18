# Delta for tui

## ADDED Requirements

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

## MODIFIED Requirements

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
