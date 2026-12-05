# Delta for replay-run-log

## ADDED Requirements

### Requirement: URLs in free text are taken whole

A URL in free text (messages, warnings, output tails) MUST be taken as one span up to the next whitespace, `"`, `<` or `>`, so that `'` and a backtick inside its userinfo, path, query or fragment cannot end it early. Trailing wrapper punctuation (`'`, a backtick, `)`, `,`, `.`, `;`) that is not part of the URL MUST stay outside the span. A URL nested in the path of another URL MUST lose its own credentials, query and fragment.

#### Scenario: Apostrophe in the path
- GIVEN the text `net::ERR_UNSAFE_PORT at http://127.0.0.1:9/wiki/Ender's_Game?session=SECRET#frag`
- WHEN logged
- THEN the text keeps `http://127.0.0.1:9/wiki/Ender's_Game` and holds neither `SECRET` nor `frag`

#### Scenario: Quoted URL
- GIVEN the text `see 'https://site.test/x?y=1' now`
- WHEN logged
- THEN the text is `see 'https://site.test/x' now`

### Requirement: Typed values are redacted at any length

Blanking typed values MUST work for a value of any length, MUST NOT depend on a regular expression built from the values, and MUST cost no more than one pass over each text per value. The matcher MUST be built once per run log.

#### Scenario: Very long typed value
- GIVEN a fill of 20,000 characters
- WHEN the run ends
- THEN `run.json` is written and the value is absent from it

## MODIFIED Requirements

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
