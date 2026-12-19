# Delta for recording-capture

## ADDED Requirements

### Requirement: Client certificate request detection

While a recording runs, the system MUST watch every failed request in the recording's browser context (every page and popup, any resource type). A failed request whose error text is exactly `net::ERR_BAD_SSL_CLIENT_AUTH_CERT` or `net::ERR_SSL_CLIENT_AUTH_CERT_NEEDED` and whose URL is https MUST yield the normalized origin of that URL (scheme and host lowercased, default port dropped, path, query and fragment stripped). Failures with any other error text, and failures whose URL is not https or cannot be parsed, MUST be ignored. A detection MUST NOT be recorded as a timeline event and MUST NOT change the offsets, count or content of recorded events. Detection is best effort: sites that do not require a certificate, or that ask for one optionally, produce nothing.

#### Scenario: Certificate needed error on https
- GIVEN a failed request to `https://secure.test/app` with error `net::ERR_SSL_CLIENT_AUTH_CERT_NEEDED`
- WHEN the failure is classified
- THEN the result is the origin `https://secure.test`

#### Scenario: Bad certificate error on https
- GIVEN a failed request to `HTTPS://Secure.test:443/x?y=1#z` with error `net::ERR_BAD_SSL_CLIENT_AUTH_CERT`
- WHEN the failure is classified
- THEN the result is the origin `https://secure.test`

#### Scenario: Non-default port kept
- GIVEN a failed request to `https://secure.test:8443/x` with a certificate error
- WHEN the failure is classified
- THEN the result is the origin `https://secure.test:8443`

#### Scenario: Other error ignored
- GIVEN a failed request to `https://secure.test` with error `net::ERR_CONNECTION_REFUSED`, and another with error `net::ERR_CERT_AUTHORITY_INVALID`
- WHEN each failure is classified
- THEN neither yields an origin

#### Scenario: Http URL ignored
- GIVEN a failed request to `http://plain.test/x` with error `net::ERR_BAD_SSL_CLIENT_AUTH_CERT`
- WHEN the failure is classified
- THEN no origin is yielded

#### Scenario: Unparsable URL ignored
- GIVEN a failed request whose URL is `not a url` with a certificate error
- WHEN the failure is classified
- THEN no origin is yielded and no error is raised

#### Scenario: Popup and subresource covered
- GIVEN a popup page, and a script request on the main page, both failing with a certificate error on `https://secure.test`
- WHEN the recording runs
- THEN each failure is reported to the session, regardless of page or resource type

#### Scenario: Not a timeline event
- GIVEN a recording with three events during which one certificate failure happens
- WHEN the recording is saved
- THEN `events` still has exactly three entries with unchanged offsets

### Requirement: Certificate requests collected and saved

The recording run MUST collect the detected origins in first-seen order, de-duplicated, skipping the origins the launch certificate covers, and keep up to 64 distinct origins (twice the saved limit) so covered ones can still be dropped later. On save, it MUST remove every origin covered by the recording's saved certificate assignment (the assignment origins after the existing merge of user origins with those derived from recorded events) and only then keep at most 32. When at least one origin remains, `recording.json` MUST carry them as the optional field `certificateRequests`; when none remains, the field MUST be omitted so a recording without requests is byte-identical to one saved before this feature. `schemaVersion` MUST stay 2. Requesting origins MUST NOT be merged into the saved assignment automatically. The origins MUST be exposed to the caller exactly as persisted, by the saved-recording view the composition builds from what the last save attempt stored (empty when that attempt failed), and not by the recording the session returns from stop.

#### Scenario: No request
- GIVEN a recording during which no certificate failure happened
- WHEN it is saved
- THEN `recording.json` has no `certificateRequests` field and its bytes equal what the previous version wrote

#### Scenario: One origin
- GIVEN one certificate failure for `https://secure.test` and a session without a certificate
- WHEN the recording is saved
- THEN `certificateRequests` is `["https://secure.test"]` and there is no certificate assignment

#### Scenario: Repeated origin
- GIVEN three certificate failures for `https://secure.test` and one for `https://other.test`, in that order
- WHEN saved
- THEN `certificateRequests` is `["https://secure.test", "https://other.test"]`

#### Scenario: Covered origin removed
- GIVEN a session with certificate `c1` for `https://a.test`, a recorded navigation to `https://b.test`, and certificate failures for `https://a.test`, `https://b.test` and `https://c.test`
- WHEN saved
- THEN the assignment origins are `https://a.test`, `https://b.test` and `certificateRequests` is `["https://c.test"]`

#### Scenario: All covered
- GIVEN a session with certificate `c1` for `https://a.test` and a failure for `https://a.test` only
- WHEN saved
- THEN `certificateRequests` is omitted

#### Scenario: Assignment not extended
- GIVEN a session with certificate `c1` for `https://a.test` and a failure for `https://c.test`
- WHEN saved
- THEN the assignment origins are `https://a.test` only

#### Scenario: Cap
- GIVEN certificate failures for 40 distinct https origins and a session without a certificate
- WHEN saved
- THEN `certificateRequests` holds the first 32 in first-seen order

#### Scenario: Covered origins do not take cap slots
- GIVEN a session with a certificate for 32 origins and certificate failures for those 32 origins followed by 32 other distinct origins
- WHEN saved
- THEN `certificateRequests` holds the 32 other origins in first-seen order

#### Scenario: Saved on interruption
- GIVEN a certificate failure followed by the browser being closed by the user
- WHEN the recording is saved
- THEN `certificateRequests` contains the origin

#### Scenario: Save result exposes the origins
- GIVEN a saved recording whose `certificateRequests` is `["https://c.test"]`
- WHEN the save result is read
- THEN it lists exactly `https://c.test`
