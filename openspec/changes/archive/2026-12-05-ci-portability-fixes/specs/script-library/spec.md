# Delta for script-library

## ADDED Requirements

### Requirement: Exact certificate origins

A certificate origin MUST name one exact host. The engine offers a certificate
by the exact origin of each request, so an origin whose host contains `*` (such
as `https://*.corp.test`) MUST be rejected as `invalid-origin`: by the origins
field of the TUI, by `assignCertificate`, and when reading `recording.json`.

#### Scenario: Wildcard origin typed in the origins field

- GIVEN the origins field holds `https://a.test https://*.corp.test`
- WHEN it is validated
- THEN it is invalid with the error `invalid-origin`, and nothing is saved

#### Scenario: Wildcard origin in a stored assignment

- GIVEN a `recording.json` whose certificate assignment lists
  `https://*.corp.test`
- WHEN the recording is read
- THEN the read fails as an invalid certificate assignment
