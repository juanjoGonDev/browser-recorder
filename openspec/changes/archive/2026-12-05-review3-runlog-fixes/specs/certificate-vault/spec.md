# Delta for certificate-vault

## ADDED Requirements

### Requirement: Inspector environment names are matched in any letter case

The variables the inspector child MUST NOT receive (`NODE_OPTIONS`, `DEBUG`, `DEBUG_FILE`) MUST be dropped whatever their letter case, because Windows treats `node_options` and `NODE_OPTIONS` as the same variable.

#### Scenario: Lowercase variable
- GIVEN a parent environment holding `node_options`, `Debug` and `PATH`
- WHEN the inspector child starts
- THEN its environment holds `PATH` and neither of the other two
