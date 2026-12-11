# Delta for replay-run-log

## MODIFIED Requirements

### Requirement: Privacy of the log

Every URL in `run.json`, in markers and in any message MUST lose its query, its fragment and its credentials, and this MUST hold whatever the recording typed. Every URL field (step targets, navigations, requests, block) MUST reach the run-log builder without being reduced on the way (the generated script may print it already reduced) and be read as one whole URL; a step target on another page MUST be read together with its page tag (`[page2] `). Every URL, in a URL field or in free text, MUST be rebuilt piece by piece from what the WHATWG URL parser makes of it: the scheme, each host label, the port and each path segment of an `http` or `https` URL, the path segments of an `about:` URL, and the scheme alone of any other URL. A piece MUST be kept only when it shares no run of 4 characters with a typed value, compared in canonical form both as the parser writes it and as a browser shows it (percent escapes and punycode decoded), with runs that cross into the next piece, a separator, or the 3 characters of text on either side of the URL counted; any other piece MUST be written `[redacted]`. A URL whose scheme shares such a run, whose run touches no piece, that does not parse, or that is longer than 4,096 characters MUST be written `[url]`, and a URL nested in the path of another one (any scheme, or a `//` whose next segment holds `@`) MUST be written `[url]` with everything after it. Blanking pieces that only share a run with a value, and not the value itself, is accepted, and the documentation MUST say so. For every free-text and URL field of `run.json` and every warning, no typed value of 4 or more characters MUST appear in any of its variants (the value as typed and without the whitespace around it, each line of a multi-line value the same way, each also percent-encoded and browser path-encoded), no run of 4 or more of its characters MUST appear in a URL where it came from that value, and no URL MUST keep its credentials, query or fragment. Values and text MUST be compared in one canonical form: each character with its combining marks NFKC-normalized and fully case folded (`ß` and `SS` alike, `İ`, `I` and `i` alike), and a backslash read as a slash. A typed value with a lone surrogate MUST NOT stop the log from being built. No typed value MUST reach `run.json` or any output through a step description: fill, select and dialog values never appear there, sensitive or not, and a `press` of a single-character key MUST be recorded without the character. In free text (messages, warnings, output tails) every typed value of 4 or more characters MUST be blanked, found in the original text, and each line of a multi-line typed value is blanked on its own; shorter values are not, by design, because blanking them would also erase ordinary words and digits, and the documentation MUST say so. Support IDs MUST be restricted to the safe character set of their vendor entry (digits, hex digits, dots and hyphens) and the decoder MUST drop one longer than 64 characters. The log MUST NOT hold cookies, request or response headers, request bodies or response bodies.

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
- THEN the text is `at https://[redacted].[redacted]/[redacted]`

#### Scenario: Value in the query of a URL
- GIVEN a typed value `code=SECRET` and the text `at https://site.test/cb?code=SECRET#f`
- WHEN logged
- THEN the text is `at https://site.test/cb`

#### Scenario: Value a parser trimmed
- GIVEN a typed value `nW22eemW3W ` with a trailing space and a navigation to `https://shop.test/u/nW22eemW3W`
- WHEN logged
- THEN the navigation is `https://shop.test/u/[redacted]`

#### Scenario: Schemeless typed address with a default port
- GIVEN a typed value `QVZJ.test:443/KYQV` and a navigation to `https://qvzj.test/KYQV`
- WHEN logged
- THEN the navigation is `https://[redacted].[redacted]/[redacted]`

#### Scenario: Value in part of a non-ASCII host label
- GIVEN a typed value `kzxñv7` and a navigation to `https://abkzxñv7-shop.test/p`, whose host the parser writes in punycode
- WHEN logged
- THEN the navigation is `https://[redacted].test/p`

#### Scenario: Value echoed in another case
- GIVEN a typed value `Straße-Admin1` and an error message that quotes `STRASSE-ADMIN1`
- WHEN logged
- THEN the message holds `[redacted]` in its place

#### Scenario: Value equal to a page tag
- GIVEN a typed value `page2` and a `goto` to `https://shop.test/a` on the second page
- WHEN logged
- THEN the step target is `[[redacted]] https://shop.test/a`

#### Scenario: Piece that only shares a run with a value
- GIVEN a typed value `ana@example.com` and a navigation to `https://shop.example.com/cart`
- WHEN logged
- THEN the navigation is `https://shop.[redacted].[redacted]/cart`


### Requirement: URLs in free text are taken whole

A URL in free text (messages, warnings, output tails) MUST be taken as one span up to the next whitespace, `<` or `>`, so that `'`, `"` and a backtick inside its host, userinfo, path, query or fragment cannot end it early. Trailing wrapper punctuation (`'`, `"`, a backtick, `,`, `.`, `;`, `:`, `!`, `?`, `]`, `}`, and a `)` that nothing opened) that is not part of the URL MUST stay outside the span. A URL nested in the path of another URL MUST be written `[url]`, with everything after it.

#### Scenario: Apostrophe in the path
- GIVEN the text `net::ERR_UNSAFE_PORT at http://127.0.0.1:9/wiki/Ender's_Game?session=SECRET#frag`
- WHEN logged
- THEN the text keeps `http://127.0.0.1:9/wiki/Ender's_Game` and holds neither `SECRET` nor `frag`

#### Scenario: Quoted URL
- GIVEN the text `see 'https://site.test/x?y=1' now`
- WHEN logged
- THEN the text is `see 'https://site.test/x' now`

#### Scenario: Double-quoted URL
- GIVEN the text `navigated to "https://a.test/x?token=SECRET"`
- WHEN logged
- THEN the text is `navigated to "https://a.test/x"`

#### Scenario: Nested URL
- GIVEN the text `see https://a.test/r/https://user:pw@b.test/x?k=1 end`
- WHEN logged
- THEN the text is `see https://a.test/r/[url] end`


### Requirement: Typed values are redacted at any length

Blanking typed values MUST work for a value of any length, MUST NOT depend on a regular expression built from the values, and MUST cost time linear in the total length of the values and the texts, whatever the values share: many lines with a common prefix and many fills of the same value MUST NOT degrade it. The values MUST be deduplicated and normalized once per run log, and one multi-pattern matcher and one index of the 4-character runs of the values MUST be built once per run log.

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

Building the run log MUST finish well inside the save deadline. Redaction MUST have a named work budget, measured as an upper bound of the canonical characters of every variant and every indexed run of the typed values, plus the characters of the free text and URL fields read twice, each URL also as percent-encoded, with a fixed amount for each text and each URL, and the work MUST be checked against it before any variant is built. A URL longer than 4,096 characters MUST be written `[url]` without being read. When the work exceeds the budget, the log MUST keep its structured fields (version, statuses, step kinds, indexes, timings, counts, outcome, exit code, HTTP statuses and methods, request failure codes, the block's vendor and support ID, evidence file names) and replace every free-text field (names, messages, targets, URLs, warnings, output tails) with a fixed placeholder, and MUST add a warning that says so. Unredacted text MUST NEVER be written.

#### Scenario: Work over the budget
- GIVEN typed values and texts whose total length is over the budget
- WHEN `run.json` is built
- THEN every free-text field holds the placeholder, the statuses and counts are intact and no typed value appears

#### Scenario: Paste turned down before its variants are built
- GIVEN a typed value of line breaks whose variants alone would be over the budget
- WHEN `run.json` is built
- THEN it is degraded in a fraction of a second, without building those variants

#### Scenario: Very long URL
- GIVEN a `goto` to a URL of 3,000,000 characters, mostly wide characters
- WHEN `run.json` is built
- THEN the step target is `[url]`, `run.json` stays small and it is built in well under a second

#### Scenario: Signal during a replay with a long paste
- GIVEN a replay in progress with a recording that pasted 24,000 lines
- WHEN the process receives SIGTERM and the save deadline applies
- THEN `run.json` is written before the deadline
