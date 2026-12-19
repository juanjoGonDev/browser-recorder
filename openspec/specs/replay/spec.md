# Delta for replay

## Requirements

### Requirement: Replay by spawning the script

The system MUST replay by spawning `node <recordings>/<slug>/script.mjs` with a path built via `node:path` (no hardcoded separators), and MUST NOT interpret recordings itself.

#### Scenario: Windows path
- GIVEN a slug and a Windows base directory `C:\Users\me\app\recordings`
- WHEN the spawn arguments are built
- THEN the script path uses backslashes, contains no mixed separators, and handles spaces

#### Scenario: Missing script
- GIVEN `script.mjs` does not exist
- WHEN replay starts
- THEN an error names the missing file and no process is spawned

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

### Requirement: Timing tolerance

In `recorded` mode each step MUST start within ±100 ms of its recorded offset when the page allows it. In `human` mode the tolerance MUST NOT apply and drift MUST NOT be reported.
(Previously: applied to every replay, no mode distinction)

#### Scenario: Timing check
- GIVEN a recording with steps at known offsets against a local fixture page, recorded mode
- WHEN replayed
- THEN each `::step` marker time minus script start is within ±100 ms of its offset

#### Scenario: No drift in human mode
- GIVEN the same recording in human mode
- WHEN replayed
- THEN no drift value is reported and the ±100 ms check is not applied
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

### Requirement: Hover warning surfaced

A `::warn` line produced by a skipped hover MUST be surfaced like any script warning (CLI writes it to stderr, TUI lists it among warnings) without changing the success result. The CLI step line for the hover MUST stay as before; the warning is the only extra output.

#### Scenario: Modal covers a hovered header in CLI
- GIVEN a recording whose hover target is covered by a modal opened by the previous click
- WHEN replayed via `browser-recorder replay`
- THEN the result is success, exit code 0, stderr holds one warning naming the hover step, and the hover's step line is unchanged

#### Scenario: Same replay in the TUI
- GIVEN the same recording replayed from the TUI
- WHEN it finishes
- THEN the result is success and the warning is listed in the TUI warnings

#### Scenario: Working hover
- GIVEN a recording whose hovers all succeed
- WHEN replayed
- THEN no hover warning appears

#### Scenario: Later strict failure still fails
- GIVEN a skipped hover followed by a click on a missing element
- WHEN replayed
- THEN the result is failed naming the click step, and the hover warning is still reported
### Requirement: Replay with recorded browser and profile

Replay MUST run the script so it uses the browser and profile mode stored in the recording; recordings without them MUST replay with bundled Chromium and an ephemeral profile.

#### Scenario: Stored browser
- GIVEN a recording with `brave` and `managed`
- WHEN replayed
- THEN the same browser and managed directory are used

#### Scenario: Legacy recording
- GIVEN a recording without browser fields
- WHEN replayed
- THEN bundled Chromium with an ephemeral profile is used

### Requirement: Fallback reported

When the recorded browser is missing, replay MUST continue on bundled Chromium and report a visible warning.

#### Scenario: Missing browser
- GIVEN the recorded browser is not installed
- WHEN replayed
- THEN the warning is reported and the replay runs on bundled Chromium

### Requirement: Lock reported

A profile locked by another process MUST make replay fail promptly with the lock error rather than hang.

#### Scenario: Locked
- GIVEN the profile is in use
- WHEN replay starts
- THEN the result is failed with a message naming the profile, within a bounded time
### Requirement: Timing mode in replay request

A replay request MUST carry a timing mode (`recorded` default, or `human` with a delay range and optional seed). The spawned script MUST receive them as `BROWSER_RECORDER_TIMING`, `BROWSER_RECORDER_HUMAN_DELAY=<min>-<max>` and, when `BROWSER_RECORDER_SEED` is set in the parent environment, the same seed. Timing MUST NOT be persisted in the recording.

#### Scenario: Human env
- GIVEN a request with human timing `250-900`
- WHEN the spawn environment is built
- THEN timing is `human` and delay is `250-900`

#### Scenario: Default
- GIVEN no timing in the request
- WHEN built
- THEN timing is `recorded` and `recording.json` is unchanged after replay

#### Scenario: Seed forwarded
- GIVEN `BROWSER_RECORDER_SEED=42` in the parent environment
- WHEN built
- THEN the script receives seed `42`


### Requirement: Spawn contract with a certificate

When the recording has a certificate assignment, the replay MUST spawn the script child with `--openssl-legacy-provider` as a Node option before the script path and MUST hand the certificate data, password, assigned origins and `extraCaCertificates` (an array of PEM strings, always present, possibly empty) to the child as the first stdin line, before any protocol line. The hand-off stays at version 1. Secrets MUST NOT appear in argv or in the child's environment. Without an assignment the spawn MUST be unchanged in both argv and environment: no extra option, no hand-off.
(Previously: the hand-off carried only certificate data, password and origins.)

#### Scenario: With assignment
- GIVEN a recording assigned to a valid certificate and a fake spawner
- WHEN replay starts
- THEN the spawn arguments include `--openssl-legacy-provider` before the script path, the first stdin line is the hand-off, and no argument or environment value contains the password or certificate bytes

#### Scenario: Hand-off carries the list
- GIVEN a recording assigned to a certificate and completion that accepted one intermediate
- WHEN replay starts
- THEN the hand-off line has `extraCaCertificates` with exactly that intermediate as PEM and version 1

#### Scenario: Empty list still present
- GIVEN a recording assigned to a certificate and completion that accepted nothing
- WHEN replay starts
- THEN the hand-off line has `extraCaCertificates` equal to `[]`

#### Scenario: Without assignment
- GIVEN a recording without an assignment
- WHEN replay starts
- THEN the spawn arguments and environment equal those produced before this feature and stdin receives only the protocol

#### Scenario: Abort still works
- GIVEN a running replay with a certificate
- WHEN the user cancels
- THEN `abort` is sent after the hand-off and the child terminates

### Requirement: Certificate fail-fast before spawn

Before spawning, the replay MUST resolve the assigned certificate and MUST fail without spawning the replay script child when the certificate is missing from the vault, expired, or when the vault, key or keystore is unusable. The failure MUST be one of `certificate-missing`, `certificate-expired`, `vault-unreadable`, `key-missing`, `keystore-unavailable`, carry the certificate label when known and contain no secret. A certificate expiring within 30 days MUST NOT block replay. Keystore helper processes are allowed during resolution.

#### Scenario: Missing after deletion
- GIVEN a recording assigned to a certificate that was deleted
- WHEN replayed
- THEN the result is failed with `certificate-missing`, telling the user to assign another certificate, and no replay script child is spawned

#### Scenario: Expired
- GIVEN an expired certificate
- WHEN replayed
- THEN the result is failed with `certificate-expired` naming the label and no replay script child is spawned

#### Scenario: Vault unreadable
- GIVEN a vault that fails authentication
- WHEN replayed
- THEN the result is failed with `vault-unreadable`, the message MAY name the vault folder, and no replay script child is spawned

#### Scenario: Key missing
- GIVEN a keystore without the master key
- WHEN replayed
- THEN the result is failed with `key-missing`

#### Scenario: Keystore down
- GIVEN a keystore that reports itself unavailable
- WHEN replayed
- THEN the result is failed with `keystore-unavailable`

#### Scenario: Legacy provider unavailable
- GIVEN the legacy provider cannot be enabled for the child
- WHEN replayed
- THEN the replay never loads the certificate in its own process; the child's pre-check fails fast before any browser exists with the legacy-provider-unavailable text naming the label, and the replay fails with exit 1

#### Scenario: Expiring soon proceeds
- GIVEN a certificate expiring in 10 days
- WHEN replayed
- THEN the replay script child is spawned normally

#### Scenario: Recovery after reassign
- GIVEN a replay failed with `certificate-missing`
- WHEN the recording is assigned another valid certificate and replayed
- THEN the replay script child is spawned

### Requirement: Certificate rejection by the server

When the script reports a TLS client-certificate failure through `::error`, the replay MUST surface it as an ordinary failed step with the script's secret-free message, and the recording MUST NOT be modified.

#### Scenario: Server rejects
- GIVEN a script that emits `::error 2 "client certificate rejected"`
- WHEN replayed
- THEN the result is failed at step 2 with that message and `recording.json` is unchanged

### Requirement: Chain completion before spawn

For a recording with a certificate assignment, the replay MUST run the server trust completion for the assigned origins after the certificate is resolved and before the child is spawned, in both the TUI and the CLI paths, and MUST put the result in the hand-off. The completion MUST NOT run when the certificate fail-fast checks fail, and its failure or timeout MUST NOT prevent the spawn. The completion MUST add at most 10 s to the start of the replay and MUST print nothing.

#### Scenario: Order
- GIVEN a recording assigned to a valid certificate and a fake spawner and completion port
- WHEN replay starts
- THEN the completion is called after certificate resolution and before the spawn

#### Scenario: Fail-fast skips completion
- GIVEN a recording assigned to an expired certificate
- WHEN replayed
- THEN the result is failed with `certificate-expired`, the completion port is never called and no child is spawned

#### Scenario: Completion failure does not block
- GIVEN a completion port that rejects
- WHEN replay starts
- THEN the child is spawned with `extraCaCertificates` equal to `[]`

#### Scenario: Both entry points
- GIVEN the same assigned recording replayed once from the TUI path and once from the CLI path
- WHEN each replay starts
- THEN both call the completion with the same origins and hand off the same list

#### Scenario: Missing intermediate fixed end to end
- GIVEN a TLS server that requires a client certificate, omits its intermediate and serves it through AIA on a local port, and a recording assigned to it
- WHEN replayed headless
- THEN the server accepts the client certificate, because the chain check passed; with the completion stubbed to nothing the server accepts no certificate (Patchright answers a failed chain check with a 503 page, so the replay itself still ends as succeeded)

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

### Requirement: Cancel is bounded

Cancelling a replay MUST request an abort, MUST force the child to stop with SIGTERM after the grace period and MUST escalate to a forced kill (SIGKILL on POSIX, the platform forced kill on Windows) after a second deadline, so `cancel` always resolves shortly after that deadline even when the script ignores SIGTERM.

#### Scenario: Child ignores SIGTERM
- GIVEN a child that ignores SIGTERM
- WHEN the replay is cancelled
- THEN a forced kill is sent after the deadline and `cancel` resolves

### Requirement: Dialog ask over stdin

`::dialog <id> <json>` MUST be read as a pending dialog (`dialogType`, `message`, `defaultValue`). `answerDialog` MUST write `dialog <id> <json>` (`action` and `promptText`) to the script's stdin and clear the pending dialog; it MUST do nothing without one. The script MUST get `BROWSER_RECORDER_ASK_DIALOGS=1` only when the caller says it can ask (the TUI, and the command line with a terminal); the MCP server and every other caller MUST NOT set it, and the parent's value MUST NOT reach the script. A pending dialog MUST end with the run.

#### Scenario: Answer goes back
- GIVEN a `::dialog 1 {...}` line and the person accepting with text `x`
- WHEN the answer is sent
- THEN stdin receives one `dialog 1` line with `accept` and `x` and the pending dialog is cleared

#### Scenario: No ask flag
- GIVEN a replay started without the ask flag
- WHEN the script environment is built
- THEN it has no `BROWSER_RECORDER_ASK_DIALOGS`, even when the parent has one
