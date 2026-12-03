# Delta for script-library

## ADDED Requirements

### Requirement: Certificate assignment in the recording schema

`recording.json` MAY carry an optional certificate assignment: a certificate id and a list of 1 to 32 https origins. The field MUST be optional so existing files stay valid and the previous parser can ignore it. The assignment MUST hold only the certificate id and origins; it MUST NOT hold the label, CN, password, fingerprint or any key material.

#### Scenario: Round trip
- GIVEN a recording assigned to certificate `c1` with origins `https://a.test` and `https://b.test:8443`
- WHEN saved and loaded
- THEN the id and both origins are preserved in order

#### Scenario: No secrets stored
- GIVEN a recording with an assignment
- WHEN `recording.json` is read as text
- THEN it contains the certificate id and origins and none of the label, CN or fingerprint

#### Scenario: Legacy file
- GIVEN a recording with no assignment field
- WHEN loaded
- THEN it is valid, has no certificate, and the file bytes are unchanged

#### Scenario: Invalid assignment
- GIVEN an assignment whose origins are not an array of strings, is empty, has more than 32 entries, or holds a non-https or non-normalized origin
- WHEN listing
- THEN that entry is reported invalid and valid ones are returned

### Requirement: Assign and unassign certificate

The library service MUST offer ONE operation `assignCertificate(slug, assignment | null)`; a null assignment unassigns. It MUST rewrite `recording.json` and regenerate `script.mjs` with temp file plus rename, serialized per slug. Name, slug, start URL, createdAt, browser fields and events MUST remain unchanged. A missing slug MUST fail without writing. Assigning MUST NOT require the certificate to exist in the vault (the service stores the reference only); callers validate against the vault. Before writing, origins MUST be normalized (scheme and host lowercased, default port dropped, path, query and fragment stripped) and de-duplicated; a non-https origin, an empty list or more than 32 origins MUST fail without writing. Strict origin parsing applies only when reading `recording.json`.

#### Scenario: Assign applied
- GIVEN recording `demo` without a certificate
- WHEN assigned certificate `c1` with origins `https://a.test`
- THEN a reload returns `c1` and `https://a.test` with identical name, slug, browser and events
- AND `script.mjs` reflects the assignment

#### Scenario: Unassign
- GIVEN recording `demo` assigned to `c1`
- WHEN `assignCertificate("demo", null)` runs
- THEN a reload has no certificate and `script.mjs` no longer references one

#### Scenario: Normalization
- GIVEN origins `HTTPS://A.test:443/path?q=1#f` and `https://a.test`
- WHEN assigned
- THEN the stored origins are exactly one entry `https://a.test`

#### Scenario: Count bounds
- GIVEN an empty origins list, and a list of 33 distinct https origins
- WHEN each is assigned
- THEN both fail and nothing is written

#### Scenario: Non-https rejected
- GIVEN origin `http://a.test`
- WHEN assigned
- THEN the operation fails and nothing is written

#### Scenario: Concurrent assign and rename
- GIVEN an assign and a rename on the same slug start together
- WHEN both finish
- THEN they ran one after the other and the recording is valid

#### Scenario: Unknown slug
- GIVEN no recording `ghost`
- WHEN assigning to `ghost`
- THEN it fails and nothing is written

### Requirement: Origins derivation

The system MUST derive default origins from a recording's events: the https origins of the start URL and of the URLs of `goto`, `wait-for-url` and `page-opened` events, in first-seen order and de-duplicated. Non-https URLs and invalid URLs MUST be ignored.

#### Scenario: Derived from events
- GIVEN start URL `https://a.test/x`, a `goto` to `https://b.test/y`, a `page-opened` to `https://a.test/z` and a `goto` to `http://c.test`
- WHEN origins are derived
- THEN the result is `https://a.test`, `https://b.test`

#### Scenario: No https
- GIVEN only `http://` and blank URLs
- WHEN derived
- THEN the result is empty

### Requirement: Assignment preserved across other operations

Rename, change-browser and regeneration MUST preserve the certificate assignment. Deleting a certificate from the vault MUST NOT alter recordings.

#### Scenario: Rename keeps assignment
- GIVEN a recording assigned to `c1`
- WHEN renamed
- THEN the assignment is unchanged

#### Scenario: Change browser keeps assignment
- GIVEN a recording assigned to `c1`
- WHEN its browser is changed
- THEN the assignment is unchanged

### Requirement: Origin merging

The system MUST provide a merge that keeps the user's origins first, then the derived ones, de-duplicated, capped at 32.

#### Scenario: Order and dedupe
- GIVEN user origins `https://a.test` and derived `https://b.test`, `https://a.test`
- WHEN merged
- THEN the result is `https://a.test`, `https://b.test`

#### Scenario: Cap
- GIVEN 30 user origins and 5 distinct derived ones
- WHEN merged
- THEN the result has 32 entries and all 30 user entries come first

### Requirement: Library summaries expose the assignment

The library listing MUST expose each valid recording's certificate id (when assigned) so callers can count how many recordings use a certificate. Invalid recordings MUST NOT be counted.

#### Scenario: Count
- GIVEN three recordings assigned to `c1`, one to `c2` and one invalid file referencing `c1`
- WHEN summaries are listed and counted for `c1`
- THEN the result is 3
