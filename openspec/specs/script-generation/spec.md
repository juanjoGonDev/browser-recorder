# Delta for script-generation

## Requirements

### Requirement: Plain Patchright ESM output

The system MUST generate `recordings/<slug>/script.mjs` from `recording.json`, runnable with `node` only, importing `patchright` and nothing project-specific.
(Previously: imported `playwright`)

#### Scenario: Runnable
- GIVEN a valid recording
- WHEN the script is generated
- THEN the file parses as ESM and contains no import other than `patchright` and `node:` builtins

#### Scenario: Deterministic
- GIVEN the same `recording.json`
- WHEN generated twice
- THEN the outputs are byte-identical

### Requirement: Absolute-offset scheduling

In `recorded` mode each step MUST wait until its recorded `offsetMs` from script start before executing, so step duration is absorbed rather than accumulated. A step already late MUST run immediately. Human-input simulation MUST NOT delay any step past its offset: its motion runs inside the available time, compressed or replaced by the instant action as the `human-input-simulation` capability defines.
(Previously: the only scheduling behavior, with no mode and no simulation)

#### Scenario: Offset wait
- GIVEN steps at 0, 1000 and 1500 ms
- WHEN the script runs in recorded mode with a step 1 taking 400 ms
- THEN step 2 starts at about 1000 ms and step 3 at about 1500 ms (±100 ms)

#### Scenario: Late step
- GIVEN a step takes longer than the next offset
- WHEN it completes
- THEN the next step runs without extra delay

#### Scenario: Pointer motion does not delay the step
- GIVEN a click step at 1000 ms after a step that ended at 200 ms
- WHEN replayed in recorded mode
- THEN the pointer path finishes before 1000 ms and the click starts within ±100 ms of 1000 ms

### Requirement: Progress markers

The script MUST print `::step <index> <elapsedMs>` before each step, 0-based, to stdout, `::done <elapsedMs>` at the end, and `::error <index or -> <JSON string message>` on failure. It MUST also print the run-log markers: one for each main-frame navigation (sanitized URL, HTTP status), one for each failed or HTTP >= 400 request, one on a detected block (vendor, status, sanitized URL, support ID when known) and one per evidence file written. Marker names and wire format are owned by the design. Every marker payload MUST be a JSON value, MUST carry no query, fragment, credentials or typed value, and unknown markers MUST be harmless to older parsers.
(Previously: only `::step`, `::done` and `::error`)

#### Scenario: Markers
- GIVEN a 3-event recording
- WHEN the script runs
- THEN stdout contains `::step 0`, `::step 1`, `::step 2` in order

#### Scenario: Navigation marker sanitized
- GIVEN a navigation to `https://a.test/p?token=abc#x`
- WHEN the script runs
- THEN the navigation marker holds `https://a.test/p` and the status, and the string `token` appears in no marker

#### Scenario: Request marker only for problems
- GIVEN a run with successful requests and one 500
- WHEN the script runs
- THEN exactly one request marker is printed, for the 500

#### Scenario: Typed values in no marker
- GIVEN a fill with value `s3cret-Value`
- WHEN the script runs
- THEN no marker contains it

### Requirement: Event-to-code mapping

Every event type MUST map to a Patchright call: reload to `page.reload`, back/forward to `goBack`/`goForward`, new tab to a new page variable, dialog to a registered handler, file input to `setInputFiles`, drag to `dragTo`. A `wait-for-url` follow-up MUST await a NEW main-frame navigation armed before the triggering action, matched on origin and pathname, not the current URL. Click, dblclick, hover, check, drag and select-option MUST first approach their target with simulated pointer motion; scroll MUST use wheel bursts finished by an isolated-world `scrollTo` that is read back and applied again when a late tick moved the element; fill MUST be typed key by key with the `fill` fallback, all as the `human-input-simulation` capability defines. The final action for each of these events MUST still be the same Patchright call as before, except a drag that approached with a position, which hovers the source at that position, holds the button through the carry and releases it in a `finally` (without a position it is the same `dragTo`).
(Previously: click, dblclick, hover, check, drag, select, scroll and fill mapped straight to their action with no approach, wheel or typing; `wait-for-url` could resolve against the already-current URL)

#### Scenario: Multi-tab
- GIVEN events on `page` and `page2`
- WHEN generated
- THEN steps for `page2` use the `page2` variable created at its new-tab event

#### Scenario: Unknown event type
- GIVEN a recording contains an unsupported event type
- WHEN generation runs
- THEN it fails with an error naming the type and index, and no file is written

#### Scenario: Scroll inside a shadow root
- GIVEN a recorded scroll whose locator resolves inside an open shadow root (nested roots and iframe hosts included)
- WHEN the script is replayed
- THEN the element ends at exactly the recorded scroll position, and no code runs in the page's main world (no page API call, no new global or property)

#### Scenario: Same-URL reload awaited
- GIVEN a click that triggers a delayed POST then a reload of the same URL, followed by `wait-for-url`
- WHEN replayed
- THEN the follow-up resolves only after that reload, and the POST was received by the server

#### Scenario: Cross-URL navigation awaited
- GIVEN a click navigating to a different path, followed by `wait-for-url`
- WHEN replayed
- THEN the follow-up resolves once that navigation commits

#### Scenario: Earlier navigation never satisfies
- GIVEN a navigation to the target path happened before the triggering action
- WHEN the action runs and triggers no navigation
- THEN the follow-up does not resolve from the earlier navigation

#### Scenario: Navigation armed before the action
- GIVEN an action whose navigation commits immediately
- WHEN replayed
- THEN the navigation is not missed and the follow-up resolves

#### Scenario: Missing navigation
- GIVEN the expected action navigation never arrives within the default wait
- WHEN replayed
- THEN the replay fails with an error naming the step

#### Scenario: Click navigation still armed with motion
- GIVEN a click with a pointer approach followed by `wait-for-url`
- WHEN replayed
- THEN the navigation is armed after the approach and before the first press, and is not missed

#### Scenario: Passive plans never arm
- GIVEN a scroll or hover step with simulated motion
- WHEN replayed
- THEN no navigation wait is armed for it

#### Scenario: Click-into-field decided at generation
- GIVEN a click on field F followed by a fill on F, and a Tab press followed by a fill
- WHEN generated
- THEN the output marks the fills as already focused, and generating twice is byte-identical

### Requirement: Safe literals

Values and locators MUST be emitted as escaped string literals. Every recorded
string interpolated into generated code MUST use the same safe serializer,
including comparison operators in conditional predicates. Finite numbers used
in condition expressions MUST be embedded as safe string literals and
converted with `Number`, not interpolated directly as source. String literals
MUST encode `<`, `>`, and `/` as the Unicode escapes `\u003C`, `\u003E`, and
`\u002F` so script-tag delimiters stay inert in generated source.

#### Scenario: Script terminator in a value
- GIVEN a recorded string contains `</script>`
- WHEN it is emitted as a JavaScript literal
- THEN its source contains no raw `<`, `>`, or `/` and evaluates to the original string

#### Scenario: Injection
- GIVEN a fill value `"); process.exit(1); ("`
- WHEN generated
- THEN the script treats it as data and fills it verbatim

#### Scenario: Condition comparison operators
- GIVEN count and number predicates use `>=` and `<` operators
- WHEN the condition is generated
- THEN the source emits `\u003E=` and `\u003C` in string literals and parses as ESM

#### Scenario: Condition numeric values
- GIVEN a condition compares a count with `2` and a relative date with `-1` days
- WHEN the condition is generated
- THEN those finite values are passed as `Number` of safe string literals, preserve their values, and the script parses as ESM

### Requirement: Atomic generation

The script MUST be written via temp file then rename.

#### Scenario: Write failure
- GIVEN the rename fails
- WHEN generation ends
- THEN any previous `script.mjs` remains unchanged

### Requirement: Launch recorded browser and profile

The script MUST launch with `launchPersistentContext` using the recorded browser and profile mode, `viewport: null`, headed, and MUST fall back to the bundled Chromium with a printed warning when the browser is not installed. It MUST NOT write to a real profile: `copy-of-real` launches on a tool-owned copy.

#### Scenario: Managed Brave
- GIVEN a recording with `brave` and `managed`
- WHEN generated
- THEN the script launches Brave's executable on the managed directory

#### Scenario: Ephemeral
- GIVEN mode `ephemeral`
- WHEN the script runs
- THEN a temp profile is used and removed at the end

#### Scenario: Copy of real
- GIVEN mode `copy-of-real`
- WHEN the script runs
- THEN the real profile directory is not an argument of the launch

### Requirement: Old recordings

A recording without browser fields MUST generate a script using the bundled Chromium and an ephemeral profile.

#### Scenario: Legacy recording
- GIVEN `recording.json` has no browser or profile mode
- WHEN generated
- THEN the script launches bundled Chromium with an ephemeral profile
### Requirement: Timing environment contract

The generated script MUST read `BROWSER_RECORDER_TIMING` (`recorded` default; any other value MUST be treated as `recorded`), `BROWSER_RECORDER_HUMAN_DELAY` (`<min>-<max>`, default `250-900`) and optional `BROWSER_RECORDER_SEED`. The seed MUST also feed the separate simulation stream of the `human-input-simulation` capability. Output MUST stay byte-identical for the same `recording.json` regardless of these variables.
(Previously: the seed only fed the inter-step delay sequence)

#### Scenario: Unknown mode
- GIVEN `BROWSER_RECORDER_TIMING=banana`
- WHEN the script runs
- THEN it behaves as recorded mode

#### Scenario: Seed feeds both streams
- GIVEN `BROWSER_RECORDER_SEED=7`
- WHEN the script runs twice
- THEN the inter-step delays and the simulated input are each identical across the runs

### Requirement: Human timing mode

In `human` mode the script MUST wait a uniform random delay within the range after the previous step finishes, MUST NOT wait before the first step, and MUST NOT use absolute offsets. A recorded fill MUST be typed key by key with the skewed rhythm, bursts and pauses of the `human-input-simulation` capability (the range-scaled uniform per-key delay is replaced), and the field MUST end with the exact recorded value. Motion runs at natural duration and is part of the step, not of the inter-step delay. Sensitive values MUST NOT appear in any marker or output. With a seed, the delay sequence MUST be deterministic and equal to the one before this feature; without one it MAY vary.
(Previously: per-key random delay scaled from the range)

#### Scenario: Range respected
- GIVEN range `250-900` and a 4-step recording
- WHEN run in human mode
- THEN each of the 3 inter-step waits is between 250 and 900 ms

#### Scenario: First step
- GIVEN human mode
- WHEN the script starts
- THEN step 0 begins without an inter-step delay

#### Scenario: Typed fill
- GIVEN a fill with value `a"b\n€`
- WHEN replayed in human mode
- THEN keys are typed one by one and the field value equals the recorded value exactly

#### Scenario: Sensitive value
- GIVEN a fill marked sensitive
- WHEN replayed in human mode
- THEN the value appears in no stdout or stderr line

#### Scenario: Seeded determinism
- GIVEN `BROWSER_RECORDER_SEED=7`
- WHEN the script runs twice
- THEN both runs compute the same delay sequence

#### Scenario: Rhythm replaces the uniform delay
- GIVEN human mode, a fixed seed and a fill with a space in the middle
- WHEN replayed
- THEN key gaps are not uniform in the range-scaled interval and the gap after the space is longer than the median letter gap

### Requirement: Settle before close

On success the script MUST wait for network quiet (no in-flight requests for 500 ms) before `::done` and closing the browser, capped at 5 s. Reaching the cap MUST NOT fail the replay and MUST report a warning: the script prints `::warn <JSON string>` on stdout, and the replay surfaces it (the CLI writes it to stderr). The wait MUST NOT run on failure, abort or cancel, MUST apply in `recorded` and `human` modes, and MUST NOT delay any step (recorded-timing drift unaffected). Tracking MUST happen in Node from request events: no page code, no `Runtime.enable`/`Console.enable`. WebSockets MUST NOT block quiet.

#### Scenario: Pending request completes
- GIVEN the last click starts a request finishing after 800 ms
- WHEN the last step ends
- THEN `::done` is printed only after the request finished plus a 500 ms quiet window

#### Scenario: Long-polling hits cap
- GIVEN a request that never completes
- WHEN the last step ends
- THEN `::done` follows at about 5 s, exit code is 0 and a `::warn` line is printed

#### Scenario: WebSocket open
- GIVEN an open WebSocket and no other traffic
- WHEN the last step ends
- THEN the script finishes after the quiet window, without a cap warning

#### Scenario: Failure skips settle
- GIVEN a step fails while a request is in flight
- WHEN the script exits
- THEN `::error` is printed without waiting for quiet

#### Scenario: Human mode
- GIVEN human timing and the same recording
- WHEN replayed
- THEN settle behaves identically and inter-step delays are unchanged

#### Scenario: No page instrumentation
- GIVEN the generated script
- WHEN inspected and replayed
- THEN it evaluates no code in the page and enables neither `Runtime` nor `Console`

#### Scenario: Drift unaffected
- GIVEN recorded mode
- WHEN replayed
- THEN every step still starts within ±100 ms of its offset

### Requirement: Best-effort hover

A `hover` event MUST render as a call to a runtime helper that first approaches the target with simulated pointer motion, then tries the hover with a timeout of 2 s (named constant). If the hover cannot be performed (target missing, not visible, obscured, detached, timeout) the helper MUST print `::warn <JSON string>` on stdout naming the step index and the reason, and MUST continue. Motion MUST NOT itself cause a warning or a failure. A skipped hover MUST NOT fail the script, including when it is the last step. Click, dblclick, check, fill, select and drag MUST keep strict behavior (default Patchright timeout, failure stops the script). Output stays deterministic and no code runs in the page.
(Previously: the helper tried the hover directly, with no pointer approach)

#### Scenario: Hover obscured by a modal
- GIVEN a hover step on an element covered by an open modal
- WHEN replayed
- THEN a `::warn` naming that step is printed within about 2 s, the next step runs and the script ends with `::done`

#### Scenario: Hover target missing
- GIVEN a hover step whose locator matches nothing
- WHEN replayed
- THEN a `::warn` naming that step is printed and the script continues

#### Scenario: Hover that works
- GIVEN a hover step on a visible, unobstructed element
- WHEN replayed
- THEN the pointer moves along a path into the element, the hover is performed and no `::warn` is printed

#### Scenario: CSS menu hover still performed
- GIVEN a hover on a `:hover` menu followed by a click on a revealed item
- WHEN replayed
- THEN the hover is performed and the click succeeds

#### Scenario: Skipped hover as last step
- GIVEN a skipped hover is the final step
- WHEN replayed
- THEN exit code is 0 after `::warn` and `::done`

#### Scenario: Click strictness unchanged
- GIVEN a click on an obscured or missing element
- WHEN replayed
- THEN the script fails with `::error` naming the step, as before

#### Scenario: Hover moves first
- GIVEN a hover on a visible element
- WHEN replayed
- THEN a multi-point `mousemove` path ends inside the element before the hover is reported done

### Requirement: Script uses the handed-over certificate

When the recording has a certificate assignment, the generated script MUST include the certificate prelude (and the `node:tls` import it needs) and MUST launch the browser with a client certificate entry for each origin received from the parent at run time, using certificate data and password received in the same hand-off. The script text MUST contain no certificate id, label, CN, fingerprint, origins, password, certificate bytes or key. A recording without an assignment MUST generate a script byte-identical to the one generated before this feature, with no certificate prelude and no `node:tls` import.

#### Scenario: Assignment present
- GIVEN a recording with an assignment
- WHEN the script is generated
- THEN the script contains the certificate prelude and launch code that builds a client certificate entry per handed-over origin

#### Scenario: No identifying data in text
- GIVEN a recording assigned to a certificate with known id, label, CN, fingerprint, origins and password
- WHEN the script is generated
- THEN none of those values appears in the script text

#### Scenario: No assignment
- GIVEN a recording without an assignment
- WHEN the script is generated
- THEN the output is byte-identical to the output before this feature and does not mention `node:tls`

#### Scenario: Hand-off applied to origins
- GIVEN an assigned script run against a stub launcher with a valid hand-off naming origins `https://a.test` and `https://b.test`
- WHEN the launch options are captured
- THEN each origin has its own client certificate entry

### Requirement: Script fails fast without hand-over data

An assigned script MUST always read the hand-off from the first stdin line. It MUST emit `::error - <JSON string message>` with a secret-free message, exit non-zero and MUST NOT open a browser when the line is missing, stdin ends early, a timeout elapses, or the payload is malformed. There MUST be no environment-variable hand-off channel.

#### Scenario: Missing line
- GIVEN an assigned script and stdin that closes without a line
- WHEN run
- THEN `::error` is printed, the exit code is non-zero and no browser launched

#### Scenario: Timeout
- GIVEN an assigned script and stdin that stays open without a line
- WHEN the hand-off timeout elapses
- THEN the same fail-fast outcome occurs

#### Scenario: Malformed data
- GIVEN a first line that is not valid for the contract
- WHEN run
- THEN the same fail-fast outcome occurs and the message contains no part of the payload

#### Scenario: Environment is not a channel
- GIVEN an assigned script, a certificate-like value in the environment and no stdin line
- WHEN run
- THEN it fails fast and the environment value is not used

### Requirement: Hand-off before protocol

The hand-off MUST be consumed as the first stdin line, before any other stdin protocol line (such as `abort`) is interpreted. Scripts without an assignment MUST keep the unchanged protocol.

#### Scenario: Order
- GIVEN an assigned script, stdin carrying the hand-off then `abort`
- WHEN run against a stub launcher
- THEN the hand-off is read first and `abort` still stops the replay

#### Scenario: Unchanged without assignment
- GIVEN a script without an assignment
- WHEN `abort` arrives on stdin
- THEN behavior is identical to before this feature

### Requirement: Prelude sets the CA list before launch

When the recording has a certificate assignment, the generated prelude MUST, after validating the hand-off and before launching the browser, call `tls.setDefaultCACertificates` with the de-duplicated union of `tls.getCACertificates('default')`, `tls.getCACertificates('system')` and the `extraCaCertificates` received in the hand-off. The union MUST be applied even when `extraCaCertificates` is empty. A failure to read or set the list (a malformed PEM block, a throwing call, or a Node.js without these functions) MUST print nothing and leave Node's current list in place; a failure to read only the system list counts as an empty system list, and the script goes on to launch. The script text MUST NOT contain any PEM certificate or other trust data: the list comes only from the hand-off at run time. A recording without an assignment MUST generate a script byte-identical to the one generated before this feature.

#### Scenario: Union applied before launch
- GIVEN an assigned script run against a stub launcher and a stub `node:tls` with a hand-off whose `extraCaCertificates` holds one PEM
- WHEN the script runs
- THEN `setDefaultCACertificates` is called once with the default, system and extra certificates, each once, and it is called before the launcher

#### Scenario: Empty extras
- GIVEN a hand-off with `extraCaCertificates` equal to `[]`
- WHEN the script runs
- THEN `setDefaultCACertificates` is still called with the default and system certificates

#### Scenario: Duplicates removed
- GIVEN an extra PEM that equals one already in the system store
- WHEN the script runs
- THEN it appears once in the list passed to `setDefaultCACertificates`

#### Scenario: Trust failure is silent
- GIVEN a hand-off whose `extraCaCertificates` holds a malformed `BEGIN CERTIFICATE` block, and separately a stub `node:tls` whose `getCACertificates` throws
- WHEN each script runs
- THEN nothing is printed, Node's default list is unchanged and the certificate entries are still returned for the launch

#### Scenario: No trust data in text
- GIVEN an assigned recording
- WHEN the script is generated
- THEN the text contains `setDefaultCACertificates` and no `BEGIN CERTIFICATE` block

#### Scenario: No assignment unchanged
- GIVEN a recording without an assignment
- WHEN the script is generated
- THEN the output is byte-identical to the output before this feature and does not mention `setDefaultCACertificates`

### Requirement: Hand-off validates the CA list

The assigned script MUST treat a hand-off whose `extraCaCertificates` is missing, is not an array or holds a non-string item as malformed: it MUST emit `::error - <JSON string message>` with a secret-free message, exit non-zero and MUST NOT open a browser, as for any other malformed payload.

#### Scenario: Missing field
- GIVEN a hand-off line with no `extraCaCertificates`
- WHEN the script runs
- THEN `::error` is printed, the exit code is non-zero and no browser launched

#### Scenario: Wrong type
- GIVEN a hand-off whose `extraCaCertificates` is a string, and another whose array holds a number
- WHEN each is run
- THEN each fails fast and the message contains no part of the payload

### Requirement: Only navigating actions arm the navigation log

A replayed step MUST re-arm the navigation log only when it can start a main-frame navigation, and only the log of the page it acts on, so a step on one tab never hides a navigation that another tab made. A step that cannot (`scroll` and `hover`) MUST NOT re-arm it, so a `wait-for-url` that follows still sees a navigation committed since the last navigating step. Follow-up steps (`wait-for-url`, `dialog`, `set-input-files`) keep not arming. A tab the person opens acts on no page that exists yet, so its step MUST NOT re-arm any log either; it keeps its pause. Every other step kind keeps arming the log of its own page, because it may submit, click through or otherwise navigate; an input step arms it right before its first acting event, as the `human-input-simulation` capability defines.
(Previously: every other step kind re-armed the log of every page at once, a tab the person opened included)

#### Scenario: Scroll between a click and a late wait-for-url
- GIVEN a click that triggers a page-initiated navigation, a scroll recorded after it, and a `wait-for-url` for that navigation
- WHEN the script is replayed and the navigation commits before the wait starts
- THEN the scroll does not re-arm the log and the wait resolves instead of timing out

#### Scenario: Hover between a click and a late wait-for-url
- GIVEN a click that triggers a page-initiated navigation, a hover recorded after it, and a `wait-for-url` for that navigation
- WHEN the script is replayed and the navigation commits before the wait starts
- THEN the hover does not re-arm the log and the wait resolves instead of timing out

#### Scenario: A click still arms
- GIVEN a navigation committed before a click, followed by a `wait-for-url`
- WHEN the script is replayed
- THEN the click re-arms the log, the earlier navigation does not satisfy the wait, and the step fails naming the step after its timeout

#### Scenario: A tab the person opens between a navigation and its wait
- GIVEN a page that has navigated on its own, then a tab the person opens, then a `wait-for-url` on the first page for that navigation
- WHEN the script is replayed
- THEN the step of the new tab is rendered passive, re-arms no log, and the wait resolves

#### Scenario: An action on another tab
- GIVEN a navigation committed on one page, then a click on a second page, then a `wait-for-url` on the first page for that navigation
- WHEN the script is replayed
- THEN the click re-arms only the log of the second page and the wait on the first page resolves

### Requirement: Script detects blocks on main-frame documents

The generated script MUST contain the block detection of the `replay-run-log` capability: for each page, including popups, it MUST inspect every main-frame document response, treating HTTP 403 and 429 as a block and a body matching the signature table (F5, Cloudflare, Akamai, Imperva) as a block whatever the status. Detection MUST run in Node from Patchright response events, evaluate no code in the page's main world, not enable `Runtime` or `Console`, and add no import other than `patchright` and `node:` builtins. A block MUST fail the step in progress at once, with a marker and `::error`, and a non-zero exit, even when the script runs without `BROWSER_RECORDER_RUN_DIR`. It MUST NOT retry or evade.

#### Scenario: F5 200 fails the step
- GIVEN a local fixture serving the F5 rejection page with status 200 for the target of step 2
- WHEN the generated script runs headless
- THEN the block marker is printed with vendor F5 and the support ID, `::error 2` follows within 2 s and the exit code is non-zero

#### Scenario: Standalone detection
- GIVEN the script run with `node script.mjs` and no `BROWSER_RECORDER_RUN_DIR`
- WHEN the site answers 429
- THEN it fails with the block message and writes no run folder

#### Scenario: No page code
- GIVEN the generated script
- WHEN inspected
- THEN detection uses response events and bodies read in Node, evaluates no code in the page and enables neither `Runtime` nor `Console`

#### Scenario: Output stays deterministic
- GIVEN the same `recording.json`
- WHEN generated twice
- THEN the outputs are byte-identical, whether or not `BROWSER_RECORDER_RUN_DIR` is set at run time

### Requirement: Script writes failure evidence

When `BROWSER_RECORDER_RUN_DIR` is set and the run fails (a block is a failure), the script MUST write a screenshot and the HTML of every open page directly in `<BROWSER_RECORDER_RUN_DIR>` as `page-<tab>.png` and `page-<tab>.html` before closing the browser, best effort per page and bounded in time, and print one marker per file. It MUST NOT write evidence when the run succeeds, aborts or is cancelled, and MUST NOT change the exit code or the `::error` text because of a capture problem. Capture MUST evaluate nothing in the page's main world.

#### Scenario: Failing step writes evidence
- GIVEN `BROWSER_RECORDER_RUN_DIR` set and a locator step that fails with two pages open
- WHEN the script exits
- THEN two screenshots and two HTML files exist in the run folder and `::error` names the step

#### Scenario: Success writes none
- GIVEN `BROWSER_RECORDER_RUN_DIR` set and a passing run
- WHEN the script exits
- THEN no `page-*` file exists

#### Scenario: Abort writes none
- GIVEN `abort` arrives on stdin during a step
- WHEN the script exits
- THEN no evidence is written

#### Scenario: Variable unset
- GIVEN `BROWSER_RECORDER_RUN_DIR` is unset and a step fails
- WHEN the script exits
- THEN nothing is written to disk and the failure output is as before

#### Scenario: Capture problem is not the failure
- GIVEN the run directory is unwritable
- WHEN a step fails
- THEN the original `::error` and a non-zero exit are unchanged

### Requirement: Script failure paths keep running

Adding detection and evidence MUST NOT change any existing behavior of the script: step scheduling, settle before close, best-effort hover, human timing, the certificate hand-off and its fail-fast, and the exit codes keep their current contracts. A normal 200 page MUST never be reported as a block.

#### Scenario: Recorded drift unaffected
- GIVEN recorded mode against a local fixture
- WHEN replayed with detection active
- THEN every step still starts within ±100 ms of its offset

#### Scenario: Hover warning unchanged
- GIVEN a hover covered by a modal
- WHEN replayed
- THEN the `::warn` and the result are as before and no block is reported

### Requirement: Dialogs are answered by ordinal

The generated script MUST register a dialog handler on every page, with the page's dialog steps as `{ index, ordinal, action, promptText }` entries. A page MUST count the dialogs it receives; the number of a dialog is that count, moved up once for each entry of a skipped step whose ordinal is not above it. A dialog MUST be answered only by the entry with its number, and only when that entry's `action` is `accept` or `dismiss`; it MUST never take the answer of another entry. A dialog without such an entry is unanswered: with `BROWSER_RECORDER_ASK_DIALOGS=1` the script MUST print `::dialog <id> <json>` (`dialogType`, `message`, `defaultValue`) and wait for the stdin line `dialog <id> <json>` (`action`, `promptText`), one ask at a time, and answer the dialog with it; without the variable the script MUST dismiss the dialog and fail the run with a message naming the type, the text, the page and the number. Every text MUST be rendered as a literal.

#### Scenario: Gap in the ordinals
- GIVEN entries with ordinals 2 and 3 and a page that opens three dialogs
- WHEN the first opens
- THEN it is unanswered and the second and third take their own entries

#### Scenario: Untaken branch
- GIVEN an entry with ordinal 1 in a skipped branch and one with ordinal 2 in the taken branch
- WHEN the page opens its first dialog
- THEN the entry with ordinal 2 answers it

#### Scenario: Cannot ask
- GIVEN an unanswered dialog and no `BROWSER_RECORDER_ASK_DIALOGS`
- WHEN it opens
- THEN the run fails with an error that names the dialog and nothing waits
