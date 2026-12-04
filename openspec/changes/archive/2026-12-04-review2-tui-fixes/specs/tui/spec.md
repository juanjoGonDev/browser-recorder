## MODIFIED Requirements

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

- GIVEN the new recording form at 40x10 with a certificate chosen and the DEBUG refusal, the longest error the recording start can show with a focused text field
- WHEN the frame renders
- THEN the focused field and every word of the refusal, including `Unset DEBUG and start browser-recorder again.`, MUST be present
