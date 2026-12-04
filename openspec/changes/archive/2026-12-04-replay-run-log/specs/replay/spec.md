# Delta for replay

## MODIFIED Requirements

### Requirement: Progress parsing

The system MUST parse the script's progress lines from stdout, tolerating chunk splits and CRLF, and ignore other lines: `::step <index> <elapsedMs>`, `::done <elapsedMs>`, `::error <index or -> <JSON string message>`, and the run-log markers (navigation, problem request, block, evidence file) whose content MUST be folded into the replay progress. A malformed run-log marker MUST be ignored without failing the replay.
(Previously: only `::step`, `::done` and `::error`)

#### Scenario: Split chunk
- GIVEN stdout arrives as `::ste` then `p 3 1200\r\n`
- WHEN parsed
- THEN one progress event for step 3 is emitted

#### Scenario: Noise
- GIVEN a line `::step abc` or ordinary output
- WHEN parsed
- THEN no progress event is emitted

#### Scenario: Block marker folded
- GIVEN a block marker for F5, status 200, ID `123456789012345`
- WHEN parsed
- THEN the progress holds the block with vendor, status, sanitized URL and ID

#### Scenario: Malformed run-log marker
- GIVEN a block marker whose payload is not valid JSON
- WHEN parsed
- THEN it is ignored and the replay continues to its normal result

### Requirement: Exit handling

The system MUST report success on exit code 0 and failure details (code, last stderr lines) otherwise, and MUST terminate the child on user cancel. Success MUST be reported only after the script has settled. A navigation timeout MUST fail the replay with a message naming the step. A settle-cap warning on stderr MUST be surfaced (CLI prints it on stderr, TUI shows it among warnings) without changing the success result. A reported block MUST keep the result `failed` and add a block result carrying the step, vendor, status, sanitized URL and support ID; a block MUST win over the generic message of the `::error` that follows it. Every result of a replay that created a run folder MUST carry the folder path.
(Previously: no block result and no run folder path)

#### Scenario: Failing step
- GIVEN a locator no longer exists
- WHEN replay runs
- THEN the result is failed, includes the last step index and stderr tail

#### Scenario: Cancel
- GIVEN a replay is running
- WHEN the user cancels
- THEN the child process is killed and state returns to idle

#### Scenario: Navigation timeout
- GIVEN an action whose expected navigation never arrives
- WHEN replayed
- THEN the result is failed and the message names the step

#### Scenario: Success after settle
- GIVEN a last click with a delayed POST and same-URL reload
- WHEN replay reports success
- THEN the server had already recorded the POST

#### Scenario: Cap warning in CLI
- GIVEN the page never goes quiet
- WHEN replayed via `browser-recorder replay`
- THEN the result is success, exit code 0, and the warning appears on stderr

#### Scenario: Cap warning in TUI
- GIVEN the same page replayed from the TUI
- WHEN it finishes
- THEN the result is success and the warning is listed in the TUI warnings

#### Scenario: No settle on cancel
- GIVEN a replay is cancelled while requests are in flight
- WHEN the child is terminated
- THEN no quiet wait is performed

#### Scenario: Blocked result
- GIVEN the script prints a block marker for F5 with ID `123456789012345` then `::error 2 "..."`
- WHEN the replay ends
- THEN the result is failed at step 2 with a block carrying vendor, status, URL and ID, not the generic error text

#### Scenario: Result carries the folder
- GIVEN a replay that spawned the script
- WHEN it ends as success, failure, block or cancel
- THEN the result carries the run folder path

## ADDED Requirements

### Requirement: Replay writes the run log

For every replay that spawns the script, the replay MUST create the run folder before the spawn, pass it as `BROWSER_RECORDER_RUN_DIR`, write `run.json` after the child exits (also after a crash, a kill or a cancel) and then apply retention, as the `replay-run-log` capability defines. Writing the log or pruning MUST NOT change the replay result, and a failure to create the folder MUST NOT prevent the replay (the replay runs without a log, no path is reported and a visible warning says so). A failure to write the log MUST likewise add a visible, secret-free warning and nothing else. The spawn argv and environment otherwise MUST stay as before, and secrets MUST NOT reach `run.json`.

#### Scenario: Log after exit
- GIVEN a passing replay with a fake spawner
- WHEN the child exits with code 0
- THEN `run.json` exists with outcome `succeeded` and only 10 run folders remain after pruning

#### Scenario: Cancel recorded
- GIVEN the user cancels a replay
- WHEN the child is terminated
- THEN `run.json` has outcome `cancelled` and the result is cancelled

#### Scenario: Folder creation fails
- GIVEN `runs/` cannot be created
- WHEN replay starts
- THEN the script is still spawned with `BROWSER_RECORDER_RUN_DIR` set to the empty string (it is always set, so a value in the user's shell never reaches the script), the result is the usual one and carries no path, and a visible warning says the run will not be logged

#### Scenario: Log write fails
- GIVEN `run.json` cannot be written
- WHEN the replay ends
- THEN the result is unchanged (same outcome and exit code) and a visible warning says the run log could not be saved, with no secret in it

#### Scenario: Spawn contract otherwise unchanged
- GIVEN a recording without an assignment
- WHEN replay starts
- THEN argv and environment equal those before this feature plus `BROWSER_RECORDER_RUN_DIR`, and stdin receives only the protocol

#### Scenario: Pre-spawn failure
- GIVEN a certificate fail-fast error
- WHEN replayed
- THEN no folder is created and the result carries no path

### Requirement: Blocks stop the replay without retries

A block MUST end the replay as a failed result at the step in progress. The replay MUST NOT start the script again, wait for the failed step's timeout, rotate identity or proxy, or try to evade the block. The recording MUST NOT be modified.

#### Scenario: Fast failure
- GIVEN a fixture returning HTTP 429 for the document of step 1
- WHEN replayed headless
- THEN the result is failed with a block within 2 s of that response and exactly one child was spawned

#### Scenario: Recording untouched
- GIVEN a blocked replay
- WHEN it ends
- THEN `recording.json` and `script.mjs` are unchanged
