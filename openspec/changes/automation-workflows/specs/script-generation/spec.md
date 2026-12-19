# Script generation

## ADDED Requirements

### Requirement: Result evaluation in the script
The generated script MUST evaluate `assert` and `extract` steps itself with the same observation primitives as conditions, print one bounded `::result` marker per result and import only Patchright. A recording without result steps MUST generate the same script as before.

#### Scenario: Standalone run
- GIVEN a recording with an extract
- WHEN the script runs on its own
- THEN it prints the result marker and needs nothing from the parent

#### Scenario: Unchanged output
- GIVEN a recording without result steps
- WHEN the script is generated
- THEN it is byte-identical to the previous generation

### Requirement: Transform conformance
Transforms MUST behave identically in every generated script. A shared table of inputs and expected values or error codes MUST be executed against the prelude.

#### Scenario: Table
- GIVEN the conformance table
- WHEN each row runs through the prelude
- THEN every value or error code matches
