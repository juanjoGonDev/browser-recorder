# Delta for cli

## MODIFIED Requirements

### Requirement: Output streams

Each step MUST print one line (index, kind, target, elapsed) to stdout. Warnings, including the browser-fallback warning, errors and usage MUST go to stderr. The summary line MUST be `✔ <name> replayed in <s>` on success, or `✖ <name> failed at step <i> (<kind>): <message>` followed by the stderr tail on failure. A blocked replay MUST use the failure form with a message that names the vendor, the HTTP status and the support ID when known. On failure, and when blocked, the CLI MUST print one more stderr line `run log: <absolute run folder path>` when a run folder exists; a success MUST keep stderr empty and print no extra line. The CLI MUST NOT print any evidence content. `--headless` MUST run without a visible window. The CLI MUST NOT install browsers; when one is missing it MUST report the manual install command on stderr.
(Previously: no block message and no run folder line)

#### Scenario: Success
- GIVEN a passing recording
- WHEN replayed
- THEN stdout has one line per step then the `✔` line, stderr is empty, exit 0

#### Scenario: Failure
- GIVEN a step whose locator is gone
- WHEN replayed
- THEN the `✖` line names the step index and kind, stderr tail is printed, exit 1

#### Scenario: Failure shows the run folder
- GIVEN a failed replay that created a run folder
- WHEN the CLI finishes
- THEN stderr ends with `run log: ` followed by the absolute folder path, stdout has no such line, and exit is 1

#### Scenario: Fallback warning
- GIVEN the recorded browser is missing
- WHEN replayed
- THEN the warning is on stderr (not stdout) and the replay still runs on bundled Chromium

#### Scenario: Blocked by a WAF
- GIVEN a site answering with the F5 rejection page, status 200, support ID `123456789012345`
- WHEN `replay demo` runs
- THEN the `✖` line names the step and says F5 blocked it with status 200 and ID `123456789012345`, stderr has the `run log:` line, exit is 1, and the replay ended within 2 s of the response

#### Scenario: Blocked by 429
- GIVEN a site answering 429
- WHEN replayed
- THEN the `✖` line says the site rate-limited or blocked the replay with status 429 and exit is 1

#### Scenario: Success has no run line
- GIVEN a passing recording
- WHEN replayed
- THEN neither stdout nor stderr contains `run log:`

#### Scenario: No evidence content or typed values
- GIVEN a failed run with evidence and a secret fill value
- WHEN replayed
- THEN neither stream contains HTML or screenshot content, the query of any URL, or the secret value

#### Scenario: Pre-spawn failure has no run line
- GIVEN a certificate fail-fast error
- WHEN replayed
- THEN stderr holds the existing certificate message and no `run log:` line
