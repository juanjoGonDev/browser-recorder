# MCP server Specification

## Purpose

Expose saved recordings to local AI clients over the Model Context Protocol
(stdio), gated by per-client permissions the owner manages in the TUI.

## Requirements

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

`tools/list` MUST return `list_recordings`, `describe_recording`, `replay_recording`, `get_last_run`, `get_recording`, `inspect_page` and `get_editing_guide`, each with an input schema, an output schema, annotations and the permissions it needs in its description. A call MUST return `structuredContent` plus the same JSON as text. An unknown tool MUST get -32602; invalid arguments, invalid inputs, an unknown or ambiguous recording and a replay or inspection that cannot start MUST be tool errors (`isError: true`). A replay that ran and failed, found nothing or was cancelled MUST be a successful call whose result says so. Once a replay or inspection call is cancelled the server MUST NOT start a browser for it.
(Previously: four tools; no inputs; no not-found outcome.)

#### Scenario: Describe never leaks a typed value
- GIVEN a recording that fills a password and visits a URL with a query string
- WHEN `describe_recording` is called
- THEN the steps list kinds and targets without the value or the query string

#### Scenario: Replay result
- GIVEN a granted client
- WHEN `replay_recording` runs a recording that fails at step 3
- THEN the call succeeds with status `failed`, error code `step-failed`, the step index, kind and redacted target, and the run folder

#### Scenario: One replay at a time per server process
- GIVEN a replay or an inspection in progress in one server process
- WHEN another `replay_recording` or `inspect_page` arrives at the same process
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

A client MUST be identified by its lowercased `clientInfo.name`. An unknown client MUST be stored as pending with no grant. A call MUST be allowed only when the client is allowed and holds every permission the tool needs: `read`, `replay` or `edit`, and both `edit` and `replay` for `inspect_page`. `edit` MUST be off for every client, new or existing, until the owner turns it on. Grants MUST be re-read on every call so a change in the TUI applies to the next call. A denied call MUST be a tool error that names the missing permissions and says how to grant them in the TUI. The store MUST keep at most 50 clients; beyond that a new client is denied without being stored. An unreadable store MUST deny every call. The server and the TUI MUST NOT undo each other's change to the store; waiting for the other one MUST end within a bounded time with a clear error, which denies the call. A store written by a newer version MUST deny every call and MUST NOT be rewritten. A damaged store MUST deny every call and MUST be kept, moved aside, before a new one is written. The store MUST stay at version 1: a release that does not know `edit` ignores it, so the grant fails closed.
(Previously: `read` and `replay` only.)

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

#### Scenario: Inspect needs both grants
- GIVEN a client with `edit` but not `replay`
- WHEN it calls `inspect_page`
- THEN the call is denied and names `replay` as missing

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

### Requirement: Workflow descriptions

`describe_recording` MUST list every step in run order with its number, kind, depth, parent step number, branch (`then`, `else`, `body` or none) and a detail that states its condition, loop limits, pick-first check or bound value source, cleaned like the run log. It MUST return the schema version, the input declarations (name, type, description, required, default, bounds, options, sensitive) and `inputSchema`, a JSON Schema of the inputs `replay_recording` accepts. No typed value, URL query or sensitive value MUST appear.

#### Scenario: Describe the cookbook
- GIVEN the cookbook recording
- WHEN `describe_recording` is called
- THEN the repeat shows `body` children at depth 1, the pick-first detail names `{from}`, and `inputSchema` requires nothing and types `from` as a date string

### Requirement: Replay inputs over MCP

`replay_recording` MUST accept an optional `inputs` object, resolved with the same rules as the CLI; problems MUST be a tool error with one line per input and no browser started. Results of `replay_recording` and `get_last_run` MUST carry the inputs used (strings masked as in the run log), step counts (`total`, `done`, `skipped`, `notRun`), the numbers of skipped steps (at most 500), and the error codes `none-found` and `exhausted` for the not-found outcome. Activity entries MUST count inputs and never hold their values.

#### Scenario: Inputs from the client
- GIVEN the cookbook recording and a granted client
- WHEN `replay_recording` is called with `{ "from": "2027-02-01" }`
- THEN the run uses 2027-02-01 and the result lists `from` with that value

#### Scenario: No slot
- GIVEN a `from` beyond every slot
- WHEN the replay finishes
- THEN the call succeeds with status `failed` and error code `exhausted`

#### Scenario: Bad input
- GIVEN `{ "people": 9 }` for an input with max 8
- WHEN `replay_recording` is called
- THEN it is a tool error naming `people` and no browser starts

### Requirement: Recording view

`get_recording` (permission `edit`) MUST return the recording's slug, name, start URL, schema version, `revision` (16 hex characters of the SHA-256 of the file's content as read), input declarations, `durationMs` and the full step tree as stored in `events`, every step with its run-order number as `index`. It MUST replace with a masked placeholder `{ "masked": "<index>/<field>" }`: the value of a sensitive fill, every URL with a query or a fragment (adding `preview`, its origin and path), and any other string that contains a sensitive typed value. Typed text of non-sensitive fills MUST be returned. A recording over 2000 steps or 900 KiB of JSON MUST be a tool error saying it is too large to edit over MCP.

#### Scenario: Password masked, search text shown
- GIVEN a recording that fills `hunter2` into a password field and `flights to Rome` into a search box
- WHEN `get_recording` is called
- THEN the password fill's value is `{ "masked": "3/value" }` and the search fill's value is `flights to Rome`

#### Scenario: URL with a token
- GIVEN a goto to `https://site.example/a?token=abc`
- WHEN `get_recording` is called
- THEN its URL is a masked placeholder whose preview is `https://site.example/a`

### Requirement: Page inspection

`inspect_page` (permissions `edit` and `replay`) MUST take a recording, a step number `stopBefore`, optional `inputs`, optional `timing` and an optional locator `scope`, run the recording headless until that step is about to run, and stop there without performing it. It MUST return whether the step was reached (`isReached`), the page's URL without query or fragment, an accessibility snapshot of the scope (or the page) of at most 16 KiB and 400 lines with every field value removed, and at most 50 candidate elements with role, accessible name, text, up to five `data-*` attributes and suggested locators with their match counts, plus at most 20 group locators that match three or more similar elements with their counts and three sample texts. Every text MUST pass the run-log redactor for typed values and supplied inputs and be sanitized. An inspection MUST NOT be saved as a run. When the step is never reached the result MUST say why, with a `reason` (`skipped`, `failed`, `cancelled` or `never-ran`), a redacted `message` and, for a failure on the way, the failed step. The temporary script MUST be removed when the run ends.

#### Scenario: Inspect a date picker
- GIVEN the cookbook recording and `stopBefore` the pick-first step
- WHEN `inspect_page` is called with scope `css .calendar`
- THEN the result holds a snapshot of the calendar and a group locator `css button.slot` with its count and sample texts

#### Scenario: Field values hidden
- GIVEN a page where the recording typed an e-mail address into a field before the stop
- WHEN it is inspected
- THEN neither the snapshot nor any candidate contains that address

#### Scenario: Not reached
- GIVEN `stopBefore` a step in a branch the condition does not take
- WHEN it is inspected
- THEN the result says the step was not reached because its branch was skipped

### Requirement: Editing guide

`get_editing_guide` (permission `read`) MUST return a guide to the step model with an example of every step kind, predicates and candidate checks, date formats and the day grammar, inputs and templates, pick-first and repeat with their limits, masked placeholders, revisions, the inspect-then-edit workflow, and locator practice (prefer test ids, roles and labels; use a group locator with pick-first for lists and calendars; never rely on `nth` for dynamic lists). The server instructions MUST point to it. `get_recording` MUST declare the full step tree in its output schema with shared definitions.

#### Scenario: Guide on demand
- GIVEN a client with `read`
- WHEN it calls `get_editing_guide`
- THEN the text documents `pick-first`, `repeat`, every date format and the masked placeholder
