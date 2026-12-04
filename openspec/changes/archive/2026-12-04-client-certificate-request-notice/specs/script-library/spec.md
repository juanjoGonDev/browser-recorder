# Delta for script-library

## ADDED Requirements

### Requirement: Certificate requests in the recording schema

`recording.json` MAY carry an optional `certificateRequests` list of https origins that asked for a client certificate during recording and were not covered by the recording's assignment. The field MUST be optional so existing files stay valid and the previous parser can ignore it, and `schemaVersion` MUST stay 2. It is informational: parsing MUST be lenient and the field MUST NEVER make a recording invalid. A value that is not an array MUST be ignored. Any string that is a valid https URL MUST be normalized to its origin (scheme and host lowercased, default port dropped, path, query and fragment stripped); entries that are not strings, are not https or cannot be parsed MUST be dropped. The normalized origins MUST be de-duplicated in first-seen order, keeping the first 32. When the resulting list is empty the recording MUST be treated as having no requests and the parsed recording MUST NOT carry the key at all, so rewriting a recording without requests never adds the field. The field MUST hold only origins; it MUST NOT hold labels, credentials or any key material.

#### Scenario: Round trip
- GIVEN a recording with `certificateRequests` of `https://a.test` and `https://b.test:8443`
- WHEN saved and loaded
- THEN both origins are preserved in order

#### Scenario: Legacy file
- GIVEN a recording without the field
- WHEN loaded
- THEN it is valid, reports no requests, and the file bytes are unchanged

#### Scenario: Not an array ignored
- GIVEN `certificateRequests` is the string `"https://a.test"`, or the number `3`, or an object
- WHEN listing
- THEN the recording is valid and reports no requests

#### Scenario: Invalid entries dropped
- GIVEN `certificateRequests` is `["https://a.test", 7, "http://b.test", "not a url", "", "https://c.test"]`
- WHEN loaded
- THEN the recording is valid and reports `https://a.test`, `https://c.test`

#### Scenario: Entries normalized and deduplicated
- GIVEN `certificateRequests` is `["HTTPS://A.test:443/x", "https://a.test", "https://b.test"]`
- WHEN loaded
- THEN the requests are `https://a.test`, `https://b.test`

#### Scenario: Capped at 32
- GIVEN `certificateRequests` holds 40 distinct https origins
- WHEN loaded
- THEN the first 32 in order are reported

#### Scenario: Empty after cleaning
- GIVEN `certificateRequests` is `[]` or holds only invalid entries
- WHEN loaded
- THEN the recording is valid and reports no requests

### Requirement: Certificate requests preserved by library operations

Rename, change-browser, assign and unassign certificate, and script regeneration MUST preserve the recording's `certificateRequests` unchanged. Assigning a certificate MUST NOT remove or alter the field. Requested origins MUST NOT be merged into a saved assignment automatically. Library summaries MUST NOT show any marker for requests, and generated scripts MUST be unaffected by the field.

#### Scenario: Rename keeps requests
- GIVEN a recording with `certificateRequests` `["https://c.test"]`
- WHEN renamed
- THEN a reload still reports `https://c.test`

#### Scenario: Change browser keeps requests
- GIVEN a recording with requests
- WHEN its browser is changed
- THEN the requests are unchanged

#### Scenario: Assign keeps requests
- GIVEN a recording with `certificateRequests` `["https://c.test"]` and no assignment
- WHEN it is assigned certificate `c1` with origins `https://a.test`
- THEN the assignment origins are `https://a.test` only and `certificateRequests` is still `["https://c.test"]`

#### Scenario: Unassign keeps requests
- GIVEN a recording with an assignment and requests
- WHEN unassigned
- THEN `certificateRequests` is unchanged

#### Scenario: Script unaffected
- GIVEN two recordings with identical events, one with requests and one without
- WHEN their scripts are generated
- THEN the scripts are byte-identical

### Requirement: Suggested origins for assignment

The system MUST provide a pure computation of the origins to offer when assigning a certificate to a recording. Without a stored assignment, the result MUST be the requested origins first, then the origins derived from the recording's events. With a stored assignment, the result MUST be the stored origins first, then any requested origin not already among them; derived origins MUST NOT be added in that case. The result MUST be de-duplicated and capped at 32, keeping earlier entries.

#### Scenario: No assignment, requests first
- GIVEN no assignment, requests `https://c.test` and derived origins `https://a.test`, `https://c.test`
- WHEN the suggestion is computed
- THEN the result is `https://c.test`, `https://a.test`

#### Scenario: No assignment, no requests
- GIVEN no assignment, no requests and derived origins `https://a.test`
- WHEN computed
- THEN the result is `https://a.test`, as before this feature

#### Scenario: Assignment present
- GIVEN stored origins `https://a.test`, requests `https://c.test`, `https://a.test` and derived origin `https://b.test`
- WHEN computed
- THEN the result is `https://a.test`, `https://c.test`

#### Scenario: Assignment present, no requests
- GIVEN stored origins `https://a.test` and no requests
- WHEN computed
- THEN the result is `https://a.test`

#### Scenario: Cap with requests
- GIVEN no assignment, 30 requested origins and 5 distinct derived ones
- WHEN computed
- THEN the result has 32 entries and all 30 requested origins come first

#### Scenario: Cap with stored origins
- GIVEN 31 stored origins and 3 distinct requested origins
- WHEN computed
- THEN the result has 32 entries, the 31 stored first, then the first requested one
