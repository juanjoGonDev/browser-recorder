# Delta for tui

## MODIFIED Requirements

### Requirement: Import certificate flow

Errors raised by a cancelled step MUST NOT outlive it, and the error line MUST
stay visible at the minimum supported terminal size.

#### Scenario: Esc clears the error

- GIVEN a failed import step or a refused certificate picker save
- WHEN the user presses Esc
- THEN the screen MUST show no error

#### Scenario: Error visible on a short terminal

- GIVEN the import form at the minimum supported size with an error
- WHEN the frame renders
- THEN the error text MUST be present in the frame

### Requirement: Certificate picker

Focus MUST skip the origins field while "No certificate" is chosen, in the
library picker as in the new recording form. A late certificate load MUST keep
the user's choice. A long label MUST be truncated before the status and the
position are.

#### Scenario: Tab with no certificate

- GIVEN the library picker on "No certificate"
- WHEN the user presses Tab
- THEN focus MUST stay on the certificate field

#### Scenario: Late load keeps the choice

- GIVEN the user chose a certificate in the new recording form
- WHEN a second certificate list arrives
- THEN the chosen certificate MUST remain chosen

### Requirement: Narrow layouts

Library rows MUST keep recording names readable between 40 and 56 columns, and
the Certificates list MUST keep the ` (2)` suffix of duplicate labels at 80x24.

#### Scenario: Narrow library

- GIVEN a recording with a certificate at 50 columns
- WHEN the library renders
- THEN the recording name MUST be readable
