# CLI Specification

## Purpose

Run one saved recording from a command (`browser-recorder replay <name|slug>`, alias `pnpm replay`) with clear output and exit codes, optionally with human-like timing, and serve local MCP clients over stdio (`browser-recorder mcp`). No subcommand opens the TUI.

## Requirements

### Requirement: Command dispatch

The system MUST open the TUI when no subcommand is given, MUST run a replay
for `replay <name|slug>` and MUST start the stdio MCP server for `mcp`. An
unknown subcommand MUST exit 2 with usage on stderr. `-h`/`--help` and
`-v`/`--version` MUST print to stdout and exit 0 (the version equals
`package.json`).

#### Scenario: No subcommand
- GIVEN no arguments
- WHEN the binary starts
- THEN the TUI flow starts, not the CLI

#### Scenario: Help and version
- GIVEN `--help`, `-h`, `--version` or `-v`
- WHEN run
- THEN usage or the version is printed to stdout and the exit code is 0, with no replay started

#### Scenario: Unknown subcommand
- GIVEN `browser-recorder foo`
- WHEN run
- THEN usage goes to stderr and the exit code is 2

#### Scenario: MCP server
- GIVEN `browser-recorder mcp`
- WHEN run
- THEN the stdio MCP server starts, nothing but protocol messages reach stdout, and the exit code is 0 once stdin ends

#### Scenario: MCP takes no arguments
- GIVEN `browser-recorder mcp extra`, or `mcp` with `-r`, `-d` or `--headless`
- WHEN run
- THEN usage goes to stderr and the exit code is 2

### Requirement: Argument validation

Parsing MUST use `node:util` `parseArgs` with `-r/--random`, `-d/--delay <min-max>`, `--headless`. Usage errors MUST print the reason plus usage to stderr and exit 2 before anything is spawned.

#### Scenario: Unknown flag
- GIVEN `replay demo --nope`
- WHEN run
- THEN exit 2, stderr names `--nope`, nothing is spawned

#### Scenario: Missing argument
- GIVEN `replay` with no name, or `-d` with no value
- WHEN run
- THEN exit 2 and stderr names the missing argument

### Requirement: Delay range

`--delay` MUST be `<min>-<max>` with base-10 integers, `0 <= min <= max <= 60000`. The default is `250-900`. `-r` without `-d` MUST use the default. `-d` without `-r` MUST imply human timing. Neither flag means recorded timing.

#### Scenario: Valid ranges
- GIVEN `-d 100-100`, `-d 0-60000`
- WHEN parsed
- THEN both are accepted with human timing

#### Scenario: Invalid ranges
- GIVEN `-d abc`, `-d 1.5-3`, `-d 900-250`, `-d 0-60001`, `-d -5-10`, `-d 500`
- WHEN parsed
- THEN each exits 2 with a message naming the rule broken

#### Scenario: Defaults
- GIVEN `-r` alone
- WHEN run
- THEN the script receives timing `human` and delay `250-900`
- AND given `-d 10-20` alone THEN timing is `human` with `10-20`
- AND given neither THEN timing is `recorded`

### Requirement: Recording lookup

The system MUST resolve the argument by exact slug first, then by case-insensitive display name. No match MUST exit 2 naming the argument. More than one name match MUST exit 2 listing every candidate slug. A slug match MUST win over a name match.

#### Scenario: Slug vs display name
- GIVEN recording A has slug `demo` and recording B has display name `Demo`
- WHEN `replay demo` runs
- THEN A is replayed

#### Scenario: Case-insensitive name
- GIVEN one recording named `My Flow`
- WHEN `replay "my flow"` runs
- THEN it is replayed

#### Scenario: Ambiguous
- GIVEN two recordings named `Login` and `login`, neither with slug equal to the input
- WHEN `replay LOGIN` runs
- THEN exit 2 and stderr lists both slugs

#### Scenario: Not found
- GIVEN no match
- WHEN run
- THEN exit 2 and nothing is spawned

### Requirement: Output streams

Each step MUST print one line (index, kind, target, elapsed) to stdout. Warnings, including the browser-fallback warning, errors and usage MUST go to stderr. The summary line MUST be `✔ <name> replayed in <s>` on success, or `✖ <name> failed at step <i> (<kind>): <message>` followed by the stderr tail on failure. A blocked replay MUST use the failure form with a message that names the vendor, the HTTP status and the support ID when known. On failure, and when blocked, the CLI MUST print one more stderr line `Run log: <absolute run folder path>` when a run folder exists; a success MUST keep stderr empty and print no extra line. The CLI MUST NOT print any evidence content. `--headless` MUST run without a visible window. The CLI MUST NOT install browsers; when one is missing it MUST report the manual install command on stderr.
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
- THEN stderr ends with `Run log: ` followed by the absolute folder path, stdout has no such line, and exit is 1

#### Scenario: Fallback warning
- GIVEN the recorded browser is missing
- WHEN replayed
- THEN the warning is on stderr (not stdout) and the replay still runs on bundled Chromium

#### Scenario: Blocked by a WAF
- GIVEN a site answering with the F5 rejection page, status 200, support ID `123456789012345`
- WHEN `replay demo` runs
- THEN the `✖` line names the step and says F5 blocked it with status 200 and ID `123456789012345`, stderr has the `Run log:` line, exit is 1, and the replay ended within 2 s of the response

#### Scenario: Blocked by 429
- GIVEN a site answering 429
- WHEN replayed
- THEN the `✖` line says the site rate-limited or blocked the replay with status 429 and exit is 1

#### Scenario: Success has no run line
- GIVEN a passing recording
- WHEN replayed
- THEN neither stdout nor stderr contains `Run log:`

#### Scenario: No evidence content or typed values
- GIVEN a failed run with evidence and a secret fill value
- WHEN replayed
- THEN neither stream contains HTML or screenshot content, the query of any URL, or the secret value

#### Scenario: Pre-spawn failure has no run line
- GIVEN a certificate fail-fast error
- WHEN replayed
- THEN stderr holds the existing certificate message and no `Run log:` line

### Requirement: Color handling

Output MUST contain no ANSI escapes when `NO_COLOR` is set (non-empty) or stdout is not a TTY.

#### Scenario: Plain output
- GIVEN stdout is a pipe, or `NO_COLOR=1` on a TTY
- WHEN replayed
- THEN the output matches no `\x1b[` sequence

### Requirement: Exit codes and cancellation

Exit codes MUST be 0 success, 1 replay failure, 2 usage error, 3 not found (a `pick-first` matched nothing or a `repeat` was exhausted, with the outcome set to fail), 130 cancel by SIGINT, 143 cancel by SIGTERM and, on POSIX, 129 cancel by SIGHUP. SIGINT, SIGTERM and SIGHUP MUST each kill the child, print a cancel notice to stderr and exit with their code. A technical error at a `pick-first` or `repeat` step MUST still exit 1. The help text MUST list code 3.

#### Scenario: Ctrl+C
- GIVEN a replay is running
- WHEN SIGINT arrives
- THEN the child is terminated and the exit code is 130

#### Scenario: SIGTERM
- GIVEN a replay is running
- WHEN SIGTERM arrives
- THEN the child is terminated, a cancel notice is printed to stderr and the exit code is 143

#### Scenario: Nothing to book
- GIVEN the cookbook recording and a `from` beyond every slot
- WHEN `browser-recorder replay book-dentist --input from=2030-01-01` runs
- THEN the failure line names the repeat step and says it was exhausted, and the exit code is 3

#### Scenario: Broken locator is not "not found"
- GIVEN a pick-first whose candidates are all unreadable dates
- WHEN the replay runs
- THEN the exit code is 1

### Requirement: Profile permission error output

When a replay fails with `source-unreadable`, the CLI MUST print the platform-aware permission message to stderr, nothing to stdout, and exit 1. The message MUST NOT contain paths.

#### Scenario: macOS denied
- GIVEN macOS and a `copy-of-real` recording whose `Local State` read gives EPERM
- WHEN `replay demo` runs
- THEN stderr names Full Disk Access and restarting the terminal, stdout is empty and the exit code is 1

#### Scenario: Missing stays distinct
- GIVEN `Local State` is missing
- WHEN `replay demo` runs
- THEN stderr says the profile could not be found

#### Scenario: Changed browser used
- GIVEN a recording whose browser was changed in the TUI
- WHEN `replay demo` runs
- THEN the replay launches the new browser and profile

### Requirement: Certificate error output

When `browser-recorder replay <name|slug>` fails with `certificate-missing`, `certificate-expired`, `vault-unreadable`, `key-missing` or `keystore-unavailable`, the CLI MUST print one secret-free message to stderr, nothing to stdout, and exit 1. The message MUST name the certificate label when known and the recovery action (reassign, re-import or unlock the keystore). It MUST NOT contain passwords, key material or the certificate's source file path; it MAY name the vault folder. No replay script child MUST be spawned.

#### Scenario: Expired
- GIVEN a recording whose certificate is expired
- WHEN `replay demo` runs
- THEN stderr names the label and says it is expired, stdout is empty, the exit code is 1 and no replay script child is spawned

#### Scenario: Missing
- GIVEN the assigned certificate was deleted
- WHEN `replay demo` runs
- THEN stderr says the certificate is missing and suggests assigning another one, exit code 1

#### Scenario: Vault unreadable
- GIVEN a vault that fails authentication
- WHEN `replay demo` runs
- THEN stderr says the vault is unreadable, exit code 1

#### Scenario: Keystore unavailable
- GIVEN the keystore is not usable
- WHEN `replay demo` runs
- THEN stderr gives the platform-specific keystore reason, exit code 1

#### Scenario: No secrets in output
- GIVEN any of the failures with a known password in the vault fixture
- WHEN `replay demo` runs
- THEN neither stdout nor stderr contains the password or certificate bytes

### Requirement: Certificate replay success

A recording with a valid assigned certificate MUST replay through the CLI with the usual output (one stdout line per step, the success summary, empty stderr) and exit 0. For an expiring-soon certificate the CLI MUST print at most one warning line to stderr, containing the label and the days left, and nothing extra on stdout.

#### Scenario: Valid certificate
- GIVEN a passing recording with a valid certificate
- WHEN replayed via `browser-recorder replay`
- THEN stdout has one line per step then the success line, stderr is empty, exit 0

#### Scenario: Expiring soon
- GIVEN a certificate expiring in 10 days
- WHEN replayed
- THEN the replay succeeds with exit 0 and exactly one stderr warning line naming the label and the days left

### Requirement: CLI never relaunches or manages certificates

The CLI replay MUST NOT relaunch its own process: the legacy provider option applies only to the spawned script child. The CLI MUST NOT manage certificates (no import, list or delete subcommand); an unknown certificate subcommand MUST keep exiting 2 with usage on stderr.

#### Scenario: One replay child only
- GIVEN `replay demo` with a certificate
- WHEN run
- THEN exactly one replay script child is spawned and no TUI relaunch occurs

#### Scenario: No certificate subcommand
- GIVEN `browser-recorder certificate list`
- WHEN run
- THEN exit 2 and usage goes to stderr

### Requirement: Chain completion is silent in the CLI

When `browser-recorder replay` runs a recording with a certificate, the server trust completion MUST add nothing to stdout or stderr, whether it accepts intermediates, accepts none or fails. On success, stderr MUST stay empty as before. When the chain stays incomplete, the browser's own TLS error is the only report, through the existing replay failure output. The exit codes MUST NOT change because of completion.

#### Scenario: Completion succeeds
- GIVEN a certificate recording whose completion accepted an intermediate and a script that succeeds
- WHEN the CLI replays it
- THEN stderr is empty, the exit code is 0 and stdout is what it was before this feature

#### Scenario: Completion fails
- GIVEN a completion port that rejects and a script that succeeds
- WHEN the CLI replays it
- THEN stderr is empty and the exit code is 0

#### Scenario: Chain stays incomplete
- GIVEN a completion that accepted nothing and a script that fails with a TLS verification error
- WHEN the CLI replays it
- THEN the output is the existing replay failure output for that error, with no extra completion line, and the exit code is 1

#### Scenario: No certificate
- GIVEN a recording without a certificate
- WHEN the CLI replays it
- THEN the completion port is never called and the output equals the output before this feature

### Requirement: Terminal hang-up cancels the replay

On POSIX, SIGHUP (closing the terminal or a dropped SSH session) MUST be handled like SIGTERM: the replay is cancelled, its `run.json` is written, the cancel notice is printed to stderr and the exit code is 129.

#### Scenario: Terminal closed during a replay
- GIVEN `browser-recorder replay demo` is running
- WHEN the process receives SIGHUP
- THEN the replay is cancelled, `run.json` with outcome `cancelled` exists and the exit code is 129

### Requirement: Replay inputs

`browser-recorder replay <name|slug>` MUST accept `--input <name>=<value>`, any number of times, and `--input-file <path>`, where `-` reads standard input; the file MUST hold one JSON object of at most 16 KiB. Values from the file MUST be applied first and each `--input` MUST then override its name. The file MAY start with a UTF-8 byte order mark. `--input-file` given twice MUST be a usage error. A `--input` without `=`, with an empty name, or naming the same input twice MUST be a usage error. A sensitive input given with `--input` MUST be a usage error telling the user to use `--input-file`, so a secret never appears in the process list. Resolution problems MUST be printed to stderr, one line per problem naming the input, and MUST exit with code 2 before any browser starts. The help text MUST list both options.

#### Scenario: Repeated flags
- GIVEN a recording with inputs `from` (date) and `people` (number)
- WHEN `replay book-dentist --input from=+3 --input people=2` runs with today injected as 2027-01-14
- THEN the child receives `{"from":"2027-01-17","people":2}`

#### Scenario: File and override
- GIVEN `inputs.json` holding `{"from":"2027-02-01","people":4}`
- WHEN `replay book-dentist --input-file inputs.json --input people=2` runs
- THEN `from` is 2027-02-01 and `people` is 2

#### Scenario: Secret from stdin
- GIVEN a recording with a required sensitive input `pin`
- WHEN `printf '{"pin":"4321"}' | browser-recorder replay bank --input-file -` runs
- THEN the replay starts with `pin` set and the process arguments never contain `4321`

#### Scenario: Secret in argv refused
- GIVEN the same recording
- WHEN `replay bank --input pin=4321` runs
- THEN it exits 2 and says to pass `pin` with `--input-file`

#### Scenario: Missing required input
- GIVEN a recording with a required input `from`
- WHEN `replay book-dentist` runs without it
- THEN stderr names `from`, no browser starts and the exit code is 2

#### Scenario: Interrupt while the inputs file is read
- GIVEN `replay book-dentist --input-file -` waits on an open pipe
- WHEN Ctrl+C or SIGTERM arrives
- THEN the command stops waiting, no browser starts and the exit code is the signal's (130 or 143), even if the stream then ends empty

#### Scenario: Input problems are printed without control characters
- GIVEN a string input whose declared option holds a newline or an escape sequence
- WHEN a supplied value is outside the options, or the declarations cannot be loaded
- THEN each problem is printed on one line with control characters replaced, and a load failure exits 1

### Requirement: Inputs line

Before the step list, a replay with inputs MUST print one line listing every resolved input as `name=value` in declaration order, with sensitive values shown as `•••`, sanitized for the terminal.

#### Scenario: Inputs line
- GIVEN resolved inputs `from=2027-01-17`, `people=2` and a sensitive `pin`
- WHEN the replay starts
- THEN the inputs line reads `inputs  from=2027-01-17  people=2  pin=•••`

### Requirement: Loop and pick lines

The step list MUST show a repeat's iteration count (`repeat 3/12`), a pick-first's chosen position (`picked 2 of 31`) and a skipped body or pick as `skipped`, and a not-found failure line MUST say which step found nothing and why (`none of the candidates matched` or `repeated 12 times and the condition never held`).

#### Scenario: Picked line
- GIVEN a pick-first that chose the third of seven scanned candidates
- WHEN its line is printed
- THEN it reads `picked 3 of 7`

### Requirement: Ask for a missing dialog answer

With a terminal on stdin and stdout the command MUST let the script ask: it MUST show the dialog type and text (sanitized), read `a` (accept) or `d` (dismiss) for an alert, confirm or beforeunload dialog and a line of text for a prompt (empty text and an empty line accept with the default value), and send the answer. Without a terminal, for example with `--input-file -` or in CI, the script MUST NOT be allowed to ask: the run fails with the script's error naming the dialog. Ctrl+C while asking MUST cancel the replay as it does at any time.

#### Scenario: Confirm with a terminal
- GIVEN a replay that meets a confirm with no recorded answer and a terminal
- WHEN the person types `a`
- THEN the replay continues and the dialog is accepted

#### Scenario: No terminal
- GIVEN the same replay with no terminal
- WHEN the confirm opens
- THEN the command exits with a failure that names the dialog and never reads input
