## MODIFIED Requirements

### Requirement: Privacy of the log

Every URL in `run.json`, in markers and in any message MUST lose its query, its fragment and its credentials, and this MUST hold whatever the recording typed: a URL is reduced from its original text first, and typed values of 4 or more characters are blanked afterwards, so a typed value that covers the start of a URL (`https:`, `ps://`, `://user`) cannot keep its credentials. Typed values MUST also be blanked, whatever their case, in every URL of `run.json` (navigations, requests, block), in their raw, percent-encoded (`encodeURIComponent`) and browser path-encoded forms, without turning a URL into `[url]`: a value that equals a host label blanks only that label. A typed value with a lone surrogate MUST NOT stop the log from being built. No typed value MUST reach `run.json` or any output through a step description: fill, select and dialog values never appear there, sensitive or not, and a `press` of a single-character key MUST be recorded without the character. In free text (messages, warnings, output tails) every typed value of 4 or more characters MUST be blanked after URLs are reduced, and each line of a multi-line typed value is blanked on its own; shorter values are not, by design, because blanking them would also erase ordinary words and digits, and the documentation MUST say so. Support IDs MUST be restricted to the safe character set of their vendor entry (digits, hex digits, dots and hyphens) and the decoder MUST drop one longer than 64 characters. The log MUST NOT hold cookies, request or response headers, request bodies or response bodies.

#### Scenario: URL stripped
- GIVEN a navigation to `https://user:pw@shop.test/cart?token=abc#frag`
- WHEN logged
- THEN the log holds `https://shop.test/cart` and none of `user`, `pw`, `token=abc`, `frag`

#### Scenario: Typed values absent
- GIVEN a fill of `s3cret-Value` in a password field and a select of `option-secret`
- WHEN replayed, with the run succeeding and separately failing
- THEN neither value appears in `run.json`, in any evidence file name, or in stdout or stderr

#### Scenario: Single-character key hidden
- GIVEN a `press` of `p` in a field
- WHEN logged
- THEN the step entry names the kind `press` and the field but not the character, while a `press` of `Enter` keeps its key name

#### Scenario: Unsafe support ID
- GIVEN a block page whose ID text contains markup, quotes or more than 64 characters
- WHEN the block is logged
- THEN the support ID is dropped or reduced to the safe character set and length, never emitted raw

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

#### Scenario: Value covering the scheme separator
- GIVEN a typed value `https:`, `ps://`, `://user` or `https://user` and the text `https://user:pw@site.test/cb?code=SECRET#f`
- WHEN logged
- THEN the text holds neither `pw@` nor `SECRET` nor a `#`

### Requirement: Run written before the process exits

Cancelling a replay MUST NOT resolve before its `run.json` is written. The log MUST be written before the process exits on every path: the quit keys, SIGINT, SIGTERM and a crash of the TUI during a replay. On a signal or a crash the live replay MUST be cancelled and its log awaited, within the same bounded save deadline as the recording. `recordRun` MUST NEVER throw: when the log cannot be built or written it MUST return a visible, secret-free warning, and retention MUST still run.

#### Scenario: Signal during a replay
- GIVEN a replay in progress started from the TUI
- WHEN the process receives SIGTERM
- THEN the replay is cancelled and `run.json` with outcome `cancelled` exists before the process exits

#### Scenario: Unbuildable log
- GIVEN a typed value holding a lone surrogate and 10 older runs
- WHEN the run ends
- THEN `run.json` is written or a warning is returned, and at most 10 runs remain

#### Scenario: Quit during a replay
- GIVEN a running replay
- WHEN only `cancel()` is awaited
- THEN `run.json` exists with outcome `cancelled`
