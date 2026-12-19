# Replay Run Log Specification

## Purpose

Every replay leaves a local, sanitized log of what happened. When a site blocks the replay (WAF page, HTTP 403 or 429) or a step fails, the replay stops at once, says which vendor blocked it and under which support ID, and keeps screenshot and HTML evidence of every open page. Plaintext local data like `recording.json`: never committed, never printed.

## Requirements

### Requirement: Run folder per replay

Each replay that reaches the spawn of the script MUST own one folder `recordings/<slug>/runs/<timestamp>/`. The folder name MUST be a UTC timestamp that sorts lexicographically in chronological order and is a valid single path segment on every OS (no colon, no separator). Two replays starting within the same timestamp resolution MUST get distinct folders (numeric suffix). The folder MUST be created before the script starts and MUST be handed to the script as `BROWSER_RECORDER_RUN_DIR`. Failures before the script is spawned (unknown recording, certificate fail-fast, missing script) and scripts run standalone with `node script.mjs` MUST NOT create a folder.

#### Scenario: Folder created for a replay
- GIVEN recording `demo` and a replay that spawns the script
- WHEN the replay starts
- THEN `recordings/demo/runs/<timestamp>/` exists and the child environment carries its path in `BROWSER_RECORDER_RUN_DIR`

#### Scenario: Distinct folders in the same instant
- GIVEN two replays of `demo` that start in the same timestamp resolution
- WHEN both folders are created
- THEN the two folder names differ and both sort after every older run

#### Scenario: Pre-spawn failure leaves no log
- GIVEN a recording whose certificate is expired
- WHEN replayed
- THEN the replay fails with `certificate-expired` and no folder is created under `runs/`

#### Scenario: Standalone script
- GIVEN `node recordings/demo/script.mjs` run without `BROWSER_RECORDER_RUN_DIR`
- WHEN it runs and fails
- THEN no file is written under `runs/`, block detection still stops the script, and the failure is printed on stdout and stderr as before

### Requirement: Run record

The replay MUST write `run.json` in the run folder after the child exits, by temp file plus rename. It MUST be written for every outcome (`succeeded`, `failed`, `cancelled`; a block is a `failed` run with a non-null `block` field) and also when the child crashes or is killed, so a crash still leaves a log. It MUST hold: a schema version, the recording slug, start and end instants, the timing mode, the outcome, one entry per recorded step (index, kind, `describeStep` target, status `passed`, `failed`, `interrupted` or `not-run`, start offset and drift in ms), the warnings, the main-frame navigations with their HTTP status, the failed or HTTP >= 400 requests (capped), the block result when there is one, and the failure (step and message) when there is one.

#### Scenario: Normal run
- GIVEN a passing 3-step recording
- WHEN replayed
- THEN the folder holds `run.json` with outcome `succeeded`, three step entries with timings, and nothing else

#### Scenario: Failing locator step
- GIVEN step 2 targets a locator that no longer exists
- WHEN replayed
- THEN `run.json` has outcome `failed` naming step 2, its kind, its target and the message, and steps 0 and 1 appear with their timings

#### Scenario: Crash still leaves a log
- GIVEN the child dies from a signal in the middle of step 1
- WHEN the replay observes the exit
- THEN `run.json` exists with outcome `failed`, the steps seen so far and the exit information

#### Scenario: Atomic write
- GIVEN the rename of `run.json` fails
- WHEN the replay ends
- THEN no partial `run.json` is left and the replay result is unchanged

#### Scenario: Warnings recorded
- GIVEN a hover skipped with a `::warn` and a settle-cap warning
- WHEN replayed
- THEN both warnings appear in `run.json` and the outcome stays `succeeded`

### Requirement: Requests capture is capped

`run.json` MUST list main-frame navigations (URL, HTTP status, step) and only requests that failed or answered with HTTP status 400 or above; successful requests MUST NOT be listed. The request list MUST hold at most 100 entries and the navigation list at most 200 (named constants); when more occur the file MUST say how many were omitted.

#### Scenario: Only problems listed
- GIVEN a run with 50 successful requests, one 404 and one network failure
- WHEN `run.json` is written
- THEN exactly the 404 and the failure are in the request list

#### Scenario: Cap
- GIVEN 250 failed requests
- WHEN `run.json` is written
- THEN 100 are listed and the file states that 150 were omitted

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

#### Scenario: Short supplied input
- GIVEN a required string input `q` supplied as `abc`, a navigation to `https://shop.test/abc` and a message that quotes `abc`
- WHEN logged
- THEN neither the URL path piece nor the message keeps `abc`, as for the four-character `abcd`, while a three-character value a recording typed is still kept (only supplied inputs use the three-character floor)

#### Scenario: Template fill
- GIVEN a fill whose value is the template `private-password`, or `pass{pin}word`
- WHEN logged
- THEN the literal text (`private-password`, `pass` and `word`) is redacted like a typed string; placeholders are covered by the supplied inputs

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

### Requirement: Run written before the process exits

Cancelling a replay MUST NOT resolve before its `run.json` is written. The log MUST be written before the process exits on every path: the quit keys, SIGINT, SIGTERM, SIGHUP and a crash of the TUI during a replay. On a signal or a crash the live replay MUST be cancelled and its log awaited, within the same bounded save deadline as the recording. `recordRun` MUST NEVER throw: when the log cannot be built or written it MUST return a visible, secret-free warning, and retention MUST still run.
(Previously: SIGHUP was not listed and ended the process with no log.)

#### Scenario: Signal during a replay
- GIVEN a replay in progress started from the TUI
- WHEN the process receives SIGTERM
- THEN the replay is cancelled and `run.json` with outcome `cancelled` exists before the process exits

#### Scenario: Terminal closed during a replay
- GIVEN a replay in progress started from the TUI
- WHEN the process receives SIGHUP
- THEN the replay is cancelled, `run.json` with outcome `cancelled` exists and the process exits with code 129

#### Scenario: Unbuildable log
- GIVEN a typed value holding a lone surrogate and 10 older runs
- WHEN the run ends
- THEN `run.json` is written or a warning is returned, and at most 10 runs remain

#### Scenario: Quit during a replay
- GIVEN a running replay
- WHEN only `cancel()` is awaited
- THEN `run.json` exists with outcome `cancelled`

### Requirement: Run log redaction

A step target built from a URL (`goto`, `wait-for-url`, `page-opened`) MUST be reduced like every other URL in `run.json`: web URLs keep origin and path only, and every other scheme (`data:`, `file:`, `blob:`) keeps its scheme only, because its remainder can be an inline payload or a local path.
(Previously: step targets kept the full text of non-web URLs.)

#### Scenario: Data URL step target
- GIVEN a `goto` step to `data:text/html,<p>secret</p>`
- WHEN `run.json` is written
- THEN the step target is `data:`

#### Scenario: File URL step target
- GIVEN a `goto` step to `file:///Users/me/x.pdf`
- WHEN `run.json` is written
- THEN the step target is `file:`

### Requirement: Evidence on failure

When the outcome is `failed` (including a block), the script MUST write, for every page open at that moment, a screenshot and the page HTML in the run folder itself, named `page-<tab>.png` and `page-<tab>.html` per page (at most 8 pages). A `succeeded` run MUST NOT write any evidence, and a `cancelled` run MUST NOT add evidence. Evidence capture MUST be best effort per page (a closed or hung page is skipped), MUST be bounded in time so the failure is still reported promptly, and MUST NOT replace or hide the original error. Capture MUST run no code in the page's main world, MUST NOT enable `Runtime` or `Console`, and MUST NOT add a dependency. Evidence is plaintext local data: it MUST NOT be printed, logged or read by the tool, and only the folder path MAY be shown.

#### Scenario: Evidence for each open page
- GIVEN a failing step while two pages are open
- WHEN the replay ends
- THEN the run folder holds one screenshot and one HTML file for each of the two pages, and `run.json` lists the evidence file names

#### Scenario: Success has no evidence
- GIVEN a passing run
- WHEN it ends
- THEN the run folder contains `run.json` and no `page-*` file

#### Scenario: Cancel adds no evidence
- GIVEN the user cancels during step 1
- WHEN the child is terminated
- THEN `run.json` has outcome `cancelled` and no evidence was written

#### Scenario: Closed page skipped
- GIVEN a failure while one of the pages is already closed
- WHEN evidence is captured
- THEN the other page still gets its files and the original failure is reported unchanged

#### Scenario: Evidence never printed
- GIVEN a failed run with evidence
- WHEN replayed from the TUI and from the CLI
- THEN no screenshot or HTML content, and no evidence text, appears in any output; only the run folder path is shown

#### Scenario: No page instrumentation
- GIVEN the generated script
- WHEN inspected and replayed
- THEN evidence capture evaluates nothing in the main world and enables neither `Runtime` nor `Console`

### Requirement: Block detection

On every page's main-frame document response the script MUST decide whether the site blocked the replay. A response with HTTP status 403 or 429 MUST count as a block even when no signature matches (vendor `unknown`). A response whose body matches an entry of the signature table MUST count as a block whatever its status, including 200 (F5 serves its rejection page with 200). Sub-resources, XHR and iframes MUST NOT be checked. Detection MUST apply to popups and new tabs as well as the first page, and MUST work in a script run standalone. The decision MUST be made from the document response and its text body in Node, without evaluating page code. Only the beginning of the body, up to a capped size, MUST be examined.

#### Scenario: F5 page with status 200
- GIVEN a main-frame response with status 200 whose body says "The requested URL was rejected. Please consult with your administrator. Your support ID is: 123456789012345"
- WHEN the step that triggered it runs
- THEN the step fails within 2 s, the reason names vendor F5, status 200 and support ID `123456789012345`, and `run.json` has outcome `failed` with a `block` field naming F5 and the ID

#### Scenario: Rate limited by 429
- GIVEN a main-frame response with HTTP 429 and no signature in the body
- WHEN replayed
- THEN the step fails within 2 s with a block naming status 429 and vendor `unknown`

#### Scenario: 403 without signature
- GIVEN a main-frame response with HTTP 403 and a body that matches no signature
- WHEN replayed
- THEN the step fails as a block with status 403 and vendor `unknown`, and no support ID

#### Scenario: Popup blocked
- GIVEN a click that opens a new tab whose document answers with a Cloudflare block page
- WHEN replayed
- THEN the step that opened it fails as a block, `run.json` names the popup page, and evidence includes both pages

#### Scenario: Normal 200 is not a block
- GIVEN main-frame responses with status 200 and ordinary content, including a page that merely mentions the word "rejected"
- WHEN replayed
- THEN no block is reported

#### Scenario: Subresource and iframe ignored
- GIVEN a script, XHR or iframe document answering 403 while the main document answers 200
- WHEN replayed
- THEN no block is reported

#### Scenario: Block before the last wait
- GIVEN a block response arrives while a `wait-for-url` step waits for a navigation
- WHEN the response is received
- THEN that step fails at once and does not wait for its 30 s timeout

### Requirement: Signature table

The signature table MUST hold exactly one entry each for F5, Cloudflare, Akamai and Imperva. Each entry MUST name its vendor, its body signature and the way to read its support or reference ID (F5 support ID, Cloudflare Ray ID, Akamai reference number, Imperva incident ID). An entry MUST match only block or challenge pages, not ordinary content. The table MUST be extendable by adding an entry without editing the detection logic.

#### Scenario: One vendor each
- GIVEN the table
- WHEN listed
- THEN it has four entries with distinct vendors F5, Cloudflare, Akamai and Imperva

#### Scenario: ID extracted per vendor
- GIVEN a fixture block page for each vendor containing its ID
- WHEN matched
- THEN each yields its vendor and its ID

#### Scenario: Signature without an ID
- GIVEN a Cloudflare block page that carries no readable ID
- WHEN matched
- THEN the block names the vendor and omits the ID without failing the match

### Requirement: Block fails the step with a clear reason

A block MUST stop the replay at the step in progress: the script MUST print a block marker with the sanitized vendor, HTTP status, URL (without query, fragment or credentials) and support ID when known, then `::error` with a message naming the reason, vendor, status and ID, and exit non-zero. The replay MUST NOT retry, rotate identity, cookies or proxy, solve challenges, or try to evade the site's controls. The support ID MUST be shown to the user and written to the log.

#### Scenario: Message content
- GIVEN an F5 block with support ID `123456789012345` at step 3
- WHEN the replay ends
- THEN the failure message names step 3, F5, the status and the ID, and the same ID is in `run.json`

#### Scenario: No retry
- GIVEN a 429 on step 1
- WHEN replayed
- THEN the script makes no second attempt, issues no further navigation for that step and exits non-zero once

#### Scenario: Block in the settle phase
- GIVEN a block response arrives after the last step but before `::done`
- WHEN it is received
- THEN the replay fails as a block instead of reporting success

### Requirement: Retention

After each replay the system MUST keep the newest 10 run folders of the recording and delete older ones. Only folders whose name matches the timestamp format MUST be considered, never other entries. The just-written run MUST always be kept. A deletion failure MUST NOT fail the replay or change its result.

#### Scenario: Eleventh run drops the oldest
- GIVEN a recording with 10 runs
- WHEN an eleventh replay ends
- THEN 10 folders remain and the oldest one is gone

#### Scenario: Foreign entries untouched
- GIVEN `runs/` holds a file `notes.txt` and 10 timestamp folders
- WHEN another replay ends
- THEN `notes.txt` is untouched and 10 timestamp folders remain

#### Scenario: Prune failure
- GIVEN the oldest folder cannot be deleted
- WHEN the replay ends
- THEN the replay result is unchanged and no error reaches the user

#### Scenario: Retention per recording
- GIVEN recording `a` with 10 runs and recording `b` with 2
- WHEN `b` is replayed
- THEN the runs of `a` are untouched

### Requirement: Run folder shown to the user

The replay result MUST expose the run folder path whenever a folder was created, so the TUI and the CLI can show it. The path MUST be the only evidence-related text shown.

#### Scenario: Path exposed
- GIVEN any replay that created a folder
- WHEN the result is returned
- THEN it carries the absolute path of that folder

#### Scenario: No folder, no path
- GIVEN a replay that failed before spawning
- WHEN the result is returned
- THEN no path is present

### Requirement: Local plaintext data

Run folders MUST live under the already gitignored `recordings/`. SECURITY.md and README MUST state that logs and evidence are plaintext local data (they may show typed or personal content in screenshots and HTML), never to be committed, pasted or shared unreviewed, and that nothing in the tool prints them.

#### Scenario: Ignored by git
- GIVEN a run folder
- WHEN `git status` runs
- THEN the folder is not listed

#### Scenario: Documented
- GIVEN the repository docs
- WHEN read
- THEN SECURITY.md and README describe the run folder, the plaintext evidence and the retention of 10 runs

### Requirement: Out of scope behaviors stay out

The feature MUST NOT retry a replay, rotate identity, cookies or proxy, solve or bypass challenges, check sub-resources, XHR or iframes, detect blocks while recording, offer a UI to browse runs, or add a runtime dependency.

#### Scenario: No new dependency
- GIVEN `package.json` after the change
- WHEN dependencies are read
- THEN Patchright is still the only runtime dependency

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
