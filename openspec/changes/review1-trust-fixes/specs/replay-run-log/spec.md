# Delta for replay-run-log

## MODIFIED Requirements

### Requirement: Run log redaction

A step target built from a URL (`goto`, `wait-for-url`, `page-opened`) MUST be reduced like every other URL in `run.json`: web URLs keep origin and path only, and every other scheme (`data:`, `file:`, `blob:`) keeps its scheme only, because its remainder can be an inline payload or a local path.
(Previously: step targets kept the full text of non-web URLs.)

#### Scenario: Data URL step target
- GIVEN a `goto` step to `data:text/html,<p>secret</p>`
- WHEN `run.json` is written
- THEN the step target is `data:`

#### Scenario: File URL step target
- GIVEN a `goto` step to `file:///Users/me/x.pdf`
- WHEN `run.json` is written
- THEN the step target is `file:`
