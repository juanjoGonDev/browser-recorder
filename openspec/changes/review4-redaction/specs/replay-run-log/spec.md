# Delta for replay-run-log

## MODIFIED Requirements

### Requirement: Privacy of the log

Every URL in `run.json`, in markers and in any message MUST lose its query, its fragment and its credentials, and this MUST hold whatever the recording typed: every URL field (step targets, navigations, requests, block) reaches the run-log builder as it came and is read as one whole URL, typed values are found in the ORIGINAL text, URLs are reduced from the ORIGINAL text, and no text copied from the original is emitted where it overlaps a typed value: a URL that a typed value overlaps outside the parts the reduction drops, and outside its path and a host label of a plain lower-case ASCII host that the URL parser keeps as written, becomes `[url]`, so a typed value that covers the start of a URL (`https:`, `ps://`, `://user`) or that ends in punctuation (`MyPass://word!`) cannot keep its credentials or leave part of itself. For every string that reaches any `run.json` field or warning, no typed value of 4 or more characters MUST appear in any variant (raw, case-folded, percent-encoded, browser path-encoded, each line of a multi-line value, what a URL reduction leaves of it (the part before a `?` or `#`, and of that the part after the last `@`), every URL inside it with its reduced forms, and the IDNA form of a short non-ASCII value), no run of 4 or more of its characters MUST appear where it came from that value, and no URL MUST keep its credentials, query or fragment. Typed values MUST also be blanked, whatever their case, in every URL field of `run.json` (step targets, navigations, requests, block) by the same rule as free text, in all of the variants above: a value inside the path is blanked there without turning the URL into `[url]`, and a value that equals a host label of a plain host blanks only that label. A typed value with a lone surrogate MUST NOT stop the log from being built. No typed value MUST reach `run.json` or any output through a step description: fill, select and dialog values never appear there, sensitive or not, and a `press` of a single-character key MUST be recorded without the character. In free text (messages, warnings, output tails) every typed value of 4 or more characters MUST be blanked, found in the original text before any URL in it is reduced, and each line of a multi-line typed value is blanked on its own; shorter values are not, by design, because blanking them would also erase ordinary words and digits, and the documentation MUST say so. Support IDs MUST be restricted to the safe character set of their vendor entry (digits, hex digits, dots and hyphens) and the decoder MUST drop one longer than 64 characters. The log MUST NOT hold cookies, request or response headers, request bodies or response bodies.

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

#### Scenario: Value ending in wrapper punctuation
- GIVEN a typed value `MyPass://word!` quoted in an error message
- WHEN logged
- THEN the message holds `[redacted]` and no part of the value

#### Scenario: Value whose head is not a scheme character
- GIVEN a typed value `Pa$$w0rd://x` quoted in an error message
- WHEN logged
- THEN the message holds neither `w0rd` nor `Pa$$`

#### Scenario: Typed URL with a query, port or credentials
- GIVEN a typed value `https://hooks.test/services/T000/B000/XXXXSECRETXXXX?x=1`, the same with the port `:443` or `:8443`, or with the credentials `admin:Sup3rPw@`, and a step address, navigation, request and block holding that URL raw or already reduced
- WHEN logged
- THEN `run.json` does not contain `XXXXSECRETXXXX`, `Sup3rPw` or `services`

#### Scenario: Value cut by a URL reduction
- GIVEN a typed value `MyPass#2024`, `XXXXSECRETXXXX?x=1` or `admin:Sup3rPw@intranet` and a navigation whose URL holds it in its path, query, fragment or credentials
- WHEN logged
- THEN no URL field holds `MyPass`, `XXXXSECRETXXXX`, `Sup3rPw` or `intranet`

#### Scenario: URL nested in another scheme
- GIVEN the URL `https://a.test/about://h/https://user:pw@inner.test/x?q=1` in a navigation and in a message
- WHEN logged
- THEN neither holds `user:pw@` or `q=1`

#### Scenario: Value overlapping a URL partly
- GIVEN a typed value `site.test/cb?code` and the text `at https://site.test/cb?code=SECRET#f`
- WHEN logged
- THEN the text is `at [url]`

#### Scenario: Value in the query of a URL
- GIVEN a typed value `code=SECRET` and the text `at https://site.test/cb?code=SECRET#f`
- WHEN logged
- THEN the text is `at https://site.test/cb`


### Requirement: Typed values are redacted at any length

Blanking typed values MUST work for a value of any length, MUST NOT depend on a regular expression built from the values, and MUST cost time linear in the total length of the values and the texts, whatever the values share: many lines with a common prefix and many fills of the same value MUST NOT degrade it. The values MUST be deduplicated and normalized once per run log, and one multi-pattern matcher MUST be built once per run log.

#### Scenario: Very long typed value
- GIVEN a fill of 20,000 characters
- WHEN the run ends
- THEN `run.json` is written and the value is absent from it

#### Scenario: Pasted lines with a shared prefix
- GIVEN a fill of 24,000 lines that share their first characters and a message quoting one of them
- WHEN `run.json` is built
- THEN it is built within the redaction budget and the quoted line is blanked

#### Scenario: Same value filled many times
- GIVEN 100 fills of the same 43 KiB value
- WHEN `run.json` is built
- THEN it is built within the redaction budget

## ADDED Requirements

### Requirement: Run log redaction has a work budget

Building the run log MUST finish well inside the save deadline. Redaction MUST have a named work budget, measured as an upper bound of the characters of every variant of the typed values plus the characters of the free text and URL fields, with a fixed amount for each text and each URL, and the work MUST be checked against it before any variant is built. When the work exceeds it, the log MUST keep its structured fields (version, statuses, step kinds, indexes, timings, counts, outcome, exit code, HTTP statuses and methods, request failure codes, the block's vendor and support ID, evidence file names) and replace every free-text field (names, messages, targets, URLs, warnings, output tails) with a fixed placeholder, and MUST add a warning that says so. Unredacted text MUST NEVER be written.

#### Scenario: Work over the budget
- GIVEN typed values and texts whose total length is over the budget
- WHEN `run.json` is built
- THEN every free-text field holds the placeholder, the statuses and counts are intact and no typed value appears

#### Scenario: Paste turned down before its variants are built
- GIVEN a typed value of line breaks whose variants alone would be over the budget
- WHEN `run.json` is built
- THEN it is degraded in a fraction of a second, without building those variants

#### Scenario: Signal during a replay with a long paste
- GIVEN a replay in progress with a recording that pasted 24,000 lines
- WHEN the process receives SIGTERM and the save deadline applies
- THEN `run.json` is written before the deadline
