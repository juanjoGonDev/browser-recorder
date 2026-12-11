# Structured execution results

## ADDED Requirements

### Requirement: Generic result contract
All execution surfaces MUST expose the same versioned terminal result envelope with status, run ID, slug, duration, output, warnings and sanitized error. Output MUST conform to the declared JSON schema; failed or cancelled runs MUST return null output.

#### Scenario: No stock
- GIVEN a successful product check with available false
- WHEN the run finishes
- THEN status is succeeded and output.available is false

#### Scenario: Technical failure
- GIVEN a required selector no longer resolves
- WHEN extraction fails
- THEN status is failed, output is null and error has a stable code

### Requirement: Machine-readable CLI
The replay command MUST support --json and typed input. In JSON mode stdout MUST contain exactly one JSON document for controlled outcomes; logs MUST go to stderr and existing exit codes MUST remain compatible.

#### Scenario: JSON pipeline
- GIVEN a successful replay with JSON mode
- WHEN stdout is parsed
- THEN parsing succeeds without stripping progress or ANSI text

#### Scenario: Invalid protocol
- GIVEN malformed or duplicate final output from the child
- WHEN the observer settles
- THEN the run is failed and partial output is discarded
