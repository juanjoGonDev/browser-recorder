## MODIFIED Requirements

### Requirement: Privacy of the log

Every URL in `run.json`, in markers and in any message MUST lose its query, its fragment and its credentials, and this MUST hold whatever the recording typed: in free text URLs are reduced first and typed values of 4 or more characters are blanked afterwards, so a typed value that covers the start of a URL cannot keep the rest of it unreduced. Typed values MUST also be blanked in every URL of `run.json` (navigations, requests, block), in their raw, percent-encoded (`encodeURIComponent`) and browser path-encoded forms, without turning a URL into `[url]`: a value that equals a host label blanks only that label. A typed value with a lone surrogate MUST NOT stop the log from being built. All other rules of the requirement are unchanged.

#### Scenario: Value covering the scheme
- GIVEN a typed value `https://site.test` and the message `callback https://site.test/cb?code=SECRET#frag`
- WHEN logged
- THEN the message holds neither `SECRET` nor `frag` nor a `?`

#### Scenario: Value equal to a scheme
- GIVEN a typed value `https` and the text `x https://user:pw@site.test/cb?code=SECRET`
- WHEN logged
- THEN the text holds neither `pw@` nor `SECRET`

#### Scenario: Browser path encoding
- GIVEN a typed value `C++ tutorial` and a navigation to `https://shop.test/search/C++%20tutorial`
- WHEN logged
- THEN the log does not hold `C++%20tutorial`

#### Scenario: Value equal to a host label
- GIVEN a typed value `mail` and a navigation to `https://mail.example.test/inbox`
- WHEN logged
- THEN the log holds `https://[redacted].example.test/inbox`

### Requirement: Run written before the process exits

The log MUST be written before the process exits on every path: the quit keys, SIGINT, SIGTERM and a crash of the TUI during a replay. On a signal or a crash the live replay MUST be cancelled and its log awaited, within the same bounded save deadline as the recording. `recordRun` MUST NEVER throw: when the log cannot be built or written it MUST return a visible, secret-free warning, and retention MUST still run.

#### Scenario: Signal during a replay
- GIVEN a replay in progress started from the TUI
- WHEN the process receives SIGTERM
- THEN the replay is cancelled and `run.json` with outcome `cancelled` exists before the process exits

#### Scenario: Unbuildable log
- GIVEN a typed value holding a lone surrogate and 10 older runs
- WHEN the run ends
- THEN `run.json` is written or a warning is returned, and at most 10 runs remain
