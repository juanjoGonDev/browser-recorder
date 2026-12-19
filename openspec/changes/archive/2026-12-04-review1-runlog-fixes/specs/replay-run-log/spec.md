# Delta for replay-run-log

## MODIFIED Requirements

### Requirement: Privacy of the log

Every URL in `run.json`, in markers and in any message MUST lose its query, its fragment and its credentials. Typed values of 4 or more characters MUST also be blanked in every URL of `run.json` (navigations, requests, block). In free text (messages, warnings, output tails) every typed value of 4 or more characters MUST be blanked before URLs are reduced, and each line of a multi-line typed value is blanked on its own. The remaining rules of the requirement are unchanged.

#### Scenario: Multi-line value
- GIVEN a textarea fill of `first-secret` and `second-secret` on two lines
- WHEN an output tail quotes one line of it
- THEN that line is blanked in `run.json`

#### Scenario: Value containing a scheme separator
- GIVEN a typed value `MyPass://word` quoted in an error message
- WHEN logged
- THEN the message holds `[redacted]` and no part of the value

#### Scenario: Value echoed in a URL
- GIVEN a typed value `s3cret-Value` and a navigation to `https://shop.test/search/s3cret-Value`
- WHEN logged
- THEN `run.json` does not contain the value in navigations, requests or block

## ADDED Requirements

### Requirement: Run written before the process exits

Cancelling a replay MUST NOT resolve before its `run.json` is written.

#### Scenario: Quit during a replay
- GIVEN a running replay
- WHEN only `cancel()` is awaited
- THEN `run.json` exists with outcome `cancelled`
