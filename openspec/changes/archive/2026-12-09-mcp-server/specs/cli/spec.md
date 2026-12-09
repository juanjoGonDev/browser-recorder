# CLI delta: the mcp command

## MODIFIED Requirements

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
