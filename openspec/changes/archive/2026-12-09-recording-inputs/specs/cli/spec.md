# Delta for cli: replay inputs

## ADDED Requirements

### Requirement: Replay inputs

`browser-recorder replay <name|slug>` MUST accept `--input <name>=<value>`, any number of times, and `--input-file <path>`, where `-` reads standard input; the file MUST hold one JSON object of at most 16 KiB. Values from the file MUST be applied first and each `--input` MUST then override its name. The file MAY start with a UTF-8 byte order mark. `--input-file` given twice MUST be a usage error. A `--input` without `=`, with an empty name, or naming the same input twice MUST be a usage error. A sensitive input given with `--input` MUST be a usage error telling the user to use `--input-file`, so a secret never appears in the process list. Resolution problems MUST be printed to stderr, one line per problem naming the input, and MUST exit with code 2 before any browser starts. `mcp` MUST still refuse every replay option, the new ones included. The help text MUST list both options.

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

### Requirement: Inputs line

Before the step list, a replay with inputs MUST print one line listing every resolved input as `name=value` in declaration order, with sensitive values shown as `•••`, sanitized for the terminal.

#### Scenario: Inputs line
- GIVEN resolved inputs `from=2027-01-17`, `people=2` and a sensitive `pin`
- WHEN the replay starts
- THEN the inputs line reads `inputs  from=2027-01-17  people=2  pin=•••`
