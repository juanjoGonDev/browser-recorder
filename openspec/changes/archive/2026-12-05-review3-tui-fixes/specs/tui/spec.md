# Delta for tui

## ADDED Requirements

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

## MODIFIED Requirements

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
