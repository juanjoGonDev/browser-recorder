# Delta for tui

## MODIFIED Requirements

### Requirement: Import certificate flow

The error line, with its recovery instruction, MUST stay fully visible at the
minimum supported terminal size (40x10), wrapped over as many rows as it needs.
Blank spacer lines are dropped before an error line is.

#### Scenario: Wrapped error visible at 40x10

- GIVEN the import form at 40x10 with an error that wraps to several lines
- WHEN the frame renders
- THEN every line of the error MUST be present in the frame

### Requirement: Certificate picker

At the minimum supported size the new recording form and the library picker
MUST show both the focused field and the error. A long label MUST be truncated
before the status and the position are, but MUST keep a minimum readable width:
the status is shortened before the label disappears.

#### Scenario: Expiring certificate at 50 columns

- GIVEN a certificate that expires soon is chosen at 50 columns
- WHEN the picker renders
- THEN the start of its label MUST be present

#### Scenario: New recording error at the minimum size

- GIVEN the new recording form at 40x10 with a certificate chosen and an error
- WHEN the frame renders
- THEN the focused field and the whole error MUST be present
