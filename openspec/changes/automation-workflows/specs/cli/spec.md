# CLI

## ADDED Requirements

### Requirement: JSON output
`replay --json` MUST print exactly one envelope on stdout for every controlled outcome and send step lines, warnings and failure text to stderr. It MUST NOT change any exit code.

#### Scenario: Pipeline
- GIVEN a successful replay with `--json`
- WHEN stdout is parsed
- THEN it is one JSON document with no progress or ANSI text

#### Scenario: Failure
- GIVEN a replay that fails at step 3
- WHEN run with `--json`
- THEN stdout holds a `failed` envelope with a null-valued output and the exit code is 1

### Requirement: Assertion exit code
The CLI MUST exit 4 when the run succeeded and at least one assertion is `false`. A failure, not-found or cancellation MUST keep its own code, and the help text MUST list code 4.

#### Scenario: Sold out
- GIVEN a recording whose availability assertion is false
- WHEN `replay check-product` runs
- THEN the run succeeds, the results block shows the false assertion and the exit code is 4

#### Scenario: JSON with stop
- GIVEN a false assertion with `onFalse` `stop`
- WHEN replayed with `--json`
- THEN stdout holds the envelope and the exit code is still 4

#### Scenario: Required extract missing
- GIVEN a required extract whose element never appears
- WHEN replayed
- THEN the exit code is 1, never 3 (reserved for recording not found)

#### Scenario: Failure wins
- GIVEN a false assertion followed by a failing step
- WHEN replayed
- THEN the exit code is 1

### Requirement: Human results block
Without `--json` the CLI MUST print a `results` block after the summary line, with redacted values in declaration order.

#### Scenario: Price line
- GIVEN an extracted money result
- WHEN replayed without `--json`
- THEN stdout shows `price  1234.56 EUR`
