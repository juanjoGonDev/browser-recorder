# Proposal: MCP server with a per-client permissions menu

## Intent

Let AI clients such as Claude Code drive browser-recorder over the Model
Context Protocol, while the owner decides from the TUI what each client may do.
This is the first slice of the MCP capability proposed in
`automation-workflows` (PR #23): stdio only, stdout reserved for protocol
messages, no remote listener, no editing tools, and results that never carry a
secret value.

## Scope

- `browser-recorder mcp`: a stdio MCP server (JSON-RPC 2.0, one message per
  line) written in this repository. Patchright stays the only runtime
  dependency: no SDK is added.
- Four tools over the existing services:
  - `list_recordings` (read);
  - `describe_recording` (read): steps, kinds and redacted targets, never a
    typed value, a password or a query string;
  - `replay_recording` (replay): one replay through the same launch path as the
    TUI and the CLI, with a structured result built from the redacted run log;
  - `get_last_run` (read): the latest saved run log of a recording.
- Permissions, mirroring DevBar: clients are known by the `clientInfo.name`
  they announce, unknown clients are stored as pending and denied, and each
  client holds two grants (read, replay). Grants persist in the app data
  folder and are re-read on every call.
- An activity log of every tool call: time, client, tool, outcome and a short
  fixed-vocabulary summary, never an argument.
- A TUI "MCP" screen: clients with their grant toggles, revoke, forget, the
  recent activity and the connect instructions.
- README and SECURITY notes.

## Out of scope (follow-ups)

- An "ask" mode that confirms each call: the TUI may not be running while a
  client calls, so there is nobody to ask.
- Cancel/status tools, progress notifications, typed inputs and outputs,
  dynamic per-workflow tools, editing tools and remote transports.

## Capabilities

- New: `mcp-server`.
- Modified: `cli` (the `mcp` command), `tui` (the MCP screen and menu entry).
- Internal only: `replay-run-log` gains a reader for the latest run log.

## Success criteria

- An MCP client completes the handshake, lists the four tools and gets a clear
  "grant it in the TUI" tool error until the owner grants it.
- After the owner turns on read and replay for that client in the TUI, the
  client lists, describes and replays a recording and reads its last run, and
  no typed value appears in any result or in the activity log.
- Nothing but protocol messages is ever written to stdout.
