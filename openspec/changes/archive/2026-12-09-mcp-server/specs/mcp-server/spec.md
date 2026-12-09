# MCP server Specification

## Purpose

Expose saved recordings to local AI clients over the Model Context Protocol
(stdio), gated by per-client permissions the owner manages in the TUI.

## ADDED Requirements

### Requirement: Stdio transport

`browser-recorder mcp` MUST speak JSON-RPC 2.0 over stdin and stdout, one
message per line. Stdout MUST carry protocol messages only; diagnostics go to
stderr. The server MUST NOT open any network listener. It MUST stop when stdin
ends or on SIGINT/SIGTERM, cancelling a running replay and waiting until its
profile copy is released. A line over 1 MiB MUST be answered with a parse
error, and the server MUST NOT hold more than about one line of input in
memory to find that out.

#### Scenario: Only protocol on stdout
- GIVEN a client that sends `initialize`, `tools/list` and a tool call
- WHEN the server answers
- THEN every stdout line parses as one JSON-RPC message

#### Scenario: Malformed line
- GIVEN a line that is not JSON
- WHEN it is read
- THEN the server answers a parse error (-32700) with a null id and keeps serving

#### Scenario: Line too long
- GIVEN a line of several MiB, sent in many chunks
- WHEN it is read
- THEN the server answers a parse error (-32700) with a null id, discards the rest of that line and answers the next one

#### Scenario: Batch refused
- GIVEN a JSON array
- WHEN it is read
- THEN the server answers an invalid request error (-32600)

#### Scenario: Input ends during a replay
- GIVEN a replay in progress
- WHEN stdin ends
- THEN the replay is cancelled and the process exits after its profile copy is released

### Requirement: Lifecycle

The server MUST answer `initialize` with a negotiated protocol version (the
requested one when supported, otherwise its latest), its `serverInfo`, the
`tools` capability and instructions. It MUST accept `notifications/initialized`
and answer `ping` at any time. Requests other than `ping` before `initialize`
and a second `initialize` MUST be refused. A `tools/call` whose id is still
running MUST be refused with -32600, so cancelling or closing still reaches the
first call. An unknown method MUST get -32601; unknown notifications are
ignored.

#### Scenario: Version negotiation
- GIVEN `initialize` with protocol version `2025-06-18`
- WHEN answered
- THEN the result carries `2025-06-18`
- AND an unsupported version gets the server's latest version instead

#### Scenario: Id still in use
- GIVEN a `tools/call` with id 7 still running
- WHEN another request with id 7 arrives
- THEN it is refused with an invalid request error (-32600) and `notifications/cancelled` for 7 still aborts the first call

#### Scenario: Call before initialize
- GIVEN no `initialize` yet
- WHEN `tools/list` arrives
- THEN it is refused with an invalid request error

### Requirement: Tools

`tools/list` MUST return `list_recordings`, `describe_recording`,
`replay_recording` and `get_last_run`, each with an input schema, an output
schema, annotations and the permission it needs in its description. A call
MUST return `structuredContent` plus the same JSON as text. An unknown tool
MUST get -32602; invalid arguments, an unknown or ambiguous recording and a
replay that cannot start MUST be tool errors (`isError: true`). A replay that
ran and failed or was cancelled MUST be a successful call whose result says so.
Once a replay call is cancelled the server MUST NOT start a browser for it.

#### Scenario: Describe never leaks a typed value
- GIVEN a recording that fills a password and visits a URL with a query string
- WHEN `describe_recording` is called
- THEN the steps list kinds and targets without the value or the query string

#### Scenario: Replay result
- GIVEN a granted client
- WHEN `replay_recording` runs a recording that fails at step 3
- THEN the call succeeds with status `failed`, error code `step-failed`, the step index, kind and redacted target, and the run folder

#### Scenario: One replay at a time per server process
- GIVEN a replay in progress in one server process
- WHEN another `replay_recording` arrives at the same process
- THEN it is a tool error saying a replay is already running in this server process

#### Scenario: Cancelled request
- GIVEN a replay started by request 7
- WHEN `notifications/cancelled` names request 7
- THEN the replay is cancelled and no response is sent for request 7

#### Scenario: Last run
- GIVEN a recording with saved runs
- WHEN `get_last_run` is called
- THEN the newest readable run log is returned in the replay result shape, or `run: null` when there is none

### Requirement: Per-client permissions

A client MUST be identified by its lowercased `clientInfo.name`. An unknown
client MUST be stored as pending with no grant. A call MUST be allowed only
when the client is allowed and holds the tool's permission (`read` or
`replay`). Grants MUST be re-read on every call so a change in the TUI applies
to the next call. A denied call MUST be a tool error that says how to grant it
in the TUI. The store MUST keep at most 50 clients; beyond that a new client is
denied without being stored. An unreadable store MUST deny every call. The
server and the TUI MUST NOT undo each other's change to the store; waiting for
the other one MUST end within a bounded time with a clear error, which denies
the call. A store written by a newer version MUST deny every call and MUST NOT
be rewritten. A damaged store MUST deny every call and MUST be kept, moved
aside, before a new one is written.

#### Scenario: Unknown client
- GIVEN a client never seen before
- WHEN it initializes and calls `list_recordings`
- THEN it is stored as pending and the call is denied with instructions to open browser-recorder, choose MCP and grant it

#### Scenario: Grant applies at once
- GIVEN a running session of a pending client
- WHEN the owner turns on its read grant in the TUI
- THEN its next `list_recordings` call succeeds

#### Scenario: Revoked client
- GIVEN a revoked client
- WHEN it calls any tool
- THEN the call is denied and says the access was revoked

#### Scenario: Store from a newer version
- GIVEN a grants file whose version is newer than this server's
- WHEN a client initializes or the owner changes a grant
- THEN every call is denied, the change fails with a message to update browser-recorder, and the file is unchanged

#### Scenario: Damaged store
- GIVEN a grants file that is not valid JSON
- WHEN a client initializes
- THEN the damaged file is kept as `clients.json.damaged-<time>` and a new file holds the client as pending

#### Scenario: Revoke while the client connects
- GIVEN the owner revokes a client in the TUI
- WHEN that client initializes at the same moment
- THEN the store still holds the client as revoked

### Requirement: Activity log

Every call to a known tool MUST append one entry: time, client name, tool,
outcome (`ok`, `denied` or `error`) and a summary from a fixed vocabulary
(counts, a known slug, a run status and step number). No argument value and no
error text MUST be written. The log MUST stay bounded.

#### Scenario: Denied call logged without arguments
- GIVEN a denied `replay_recording` call for `"secret search"`
- WHEN it is logged
- THEN the entry holds the client, the tool and `denied`, and not the argument
