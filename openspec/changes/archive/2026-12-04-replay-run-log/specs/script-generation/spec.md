# Delta for script-generation

## MODIFIED Requirements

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

## ADDED Requirements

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
