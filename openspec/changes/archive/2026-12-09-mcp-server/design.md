# Design: MCP server with a per-client permissions menu

## Context

`automation-workflows` (PR #23) plans an MCP server over shared services:
stdio first, stdout reserved, no remote listener, no editing tools, no secret
in results. DevBar's MCP is the owner's reference for the permission model:
clients recognised by `clientInfo.name`, created pending, approved per scope,
revoked and forgotten from a settings pane, with an activity log and
ready-to-paste connect lines. This change delivers that model for the
recordings that exist today, without the workflow engine.

## Architecture

A new capability `src/mcp-server/` follows the hexagonal layout:

| Layer | Module | Responsibility |
| --- | --- | --- |
| domain | `mcp-protocol.ts` | JSON-RPC 2.0 parsing and serialising, error codes, version negotiation, tool result shapes |
| domain | `tool-catalog.ts` | The four tools: name, permission, schemas, annotations |
| domain | `tool-arguments.ts` | Validates each tool's arguments |
| domain | `client-permissions.ts` | Client records, identify, toggle, revoke, forget, access decision, store parsing |
| domain | `activity-entry.ts` | Activity entry shape, one-line serialising, tolerant parsing |
| domain | `connect-snippets.ts` | The `claude mcp add` line and the JSON entry |
| application | `mcp-session.ts` | Lifecycle and method dispatch for one connection |
| application | `tool-calls.ts` | Permission gate, activity entry, result shaping |
| application | `tool-handlers.ts` | The four tools over the `RecorderTools` port |
| application | `serve-mcp.ts` | Reads lines, answers concurrently, drains on close |
| ports | `recorder-tools.ts`, `mcp-storage.ts`, `line-transport.ts` | What the feature needs from outside |
| adapters | `node-client-store.ts`, `node-activity-log.ts`, `stdio-line-transport.ts` | Files and stdio |

Composition wires it:

- `create-mcp-services.ts` implements `RecorderTools` over the library,
  `launchReplay`, the CLI's `findRecording` and the run log.
- `mcp-wiring.ts` creates the two stores in `<appData>/mcp/` and runs the
  server over stdio with the interrupt signals.
- `mcp-app-services.ts` implements the TUI's `AppServices.mcp` section over the
  same stores and the connect snippets.

The `cli` feature only learns a `mcp` command and calls an injected
`serveMcp()`. The TUI learns an MCP screen and talks to `AppServices.mcp`. No
feature imports another; `pnpm deps:check` enforces it.

## Decisions

### D1. A hand-written protocol, no SDK

AGENTS.md allows Patchright as the only runtime dependency. The subset we need
is small: newline-delimited JSON-RPC 2.0, `initialize`,
`notifications/initialized`, `ping`, `tools/list`, `tools/call` and
`notifications/cancelled`. Supported versions: `2025-11-25`, `2025-06-18`,
`2025-03-26`, `2024-11-05`; an unsupported request gets the latest. Batches
(arrays) are refused with -32600 because 2025-06-18 removed them. Results
always carry `structuredContent` and the same JSON as text, which older
clients read. Lines over 1 MiB are refused as parse errors.

### D2. Tool names and result shape

The tools are named after today's nouns: `list_recordings`,
`describe_recording`, `replay_recording`, `get_last_run`. They map onto the
proposal's `list_scripts`, `describe_script`, `run_script` and
`get_run_status` once published workflows exist. The replay result follows
the proposal's shared run result version 1:

```json
{
  "schemaVersion": 1,
  "runId": "2026-12-09_10-00-00",
  "slug": "login",
  "name": "Login",
  "status": "failed",
  "startedAt": "2026-12-09T10:00:00.000Z",
  "durationMs": 4230,
  "output": null,
  "warnings": [],
  "error": {
    "code": "step-failed",
    "message": "Timeout 5000ms exceeded.",
    "step": { "index": 3, "kind": "click", "target": "Send button" }
  },
  "runFolder": "/…/recordings/login/runs/2026-12-09_10-00-00"
}
```

`output` is `{}` on success (no declared outputs yet) and `null` otherwise.
Error codes: `step-failed` (a step is known), `blocked` (the run log saw a WAF
block), `replay-failed`, `cancelled`. A replay that ran is never a tool error:
the model reads `status`. A replay that cannot start (missing browser, locked
profile, refused certificate) is a tool error with the launch path's message,
which the CLI already prints, so it is safe to show.

### D3. Secret-free by reuse of the run-log redaction

Every text a result carries comes from the replay-run-log cleaners:

- `replay_recording` builds the run log in memory with `buildRunLog` (the same
  input `withRunLog` writes) and summarises it;
- `get_last_run` reads the newest readable `run.json`, which was written by the
  same builder;
- `describe_recording` cleans each step target with `cleanLogText` and each
  address with `cleanLogUrl`, using a redactor of the recording's typed values,
  exactly as the run log cleans its steps. Targets already omit fill, select
  and dialog values (`describeStep`); the redactor also blanks a typed value
  that reappears in a label, and URLs lose their query and fragment.

`stderrTail`, evidence paths, requests and navigations are never returned.
Steps are capped at 500 per description (`isTruncated`).

### D4. Permission model

Mirrors DevBar, trimmed to two groups:

- `read`: `list_recordings`, `describe_recording`, `get_last_run`;
- `replay`: `replay_recording`.

A client record holds `key` (lowercased, trimmed `clientInfo.name`, at most
100 characters), `name` (sanitized for the terminal), `status`
(`pending | allowed | revoked`), `grants` and first/last seen times.

- An unknown client is stored pending with no grant on `initialize`.
- Toggling a grant flips it and sets the status to allowed: in a menu, a
  toggle is the owner's decision.
- Revoke sets revoked and turns every grant off, so a later toggle starts from
  nothing.
- Forget deletes the record (after a y/n prompt); the next connection is
  pending again.
- A call is allowed only for an allowed client holding the tool's group.

The name is self-declared, so this is a consent boundary against a client
doing more than the owner agreed to, not authentication: any local process
running as the user can already run `browser-recorder replay` directly.
SECURITY.md says so.

### D5. Storage next to the other app data

`<appDataRoot>/mcp/clients.json` holds `{ "version": 1, "clients": [...] }`,
written atomically with the library's `atomicWriteFile` (injected by
composition). Every update takes `clients.json.lock`, re-reads the file and
applies one change, so the TUI and a server process never undo each other's
change, a revoke included. The lock is created exclusively and holds a random
owner token: only its owner deletes it. Waiting for it backs off from 10 ms to
200 ms and gives up after 10 s with a clear error, which denies the call. A
lock older than 5 s belongs to a dead holder: it is renamed away, and a taker
that finds another token in what it moved (a fresh lock created meanwhile)
puts it back. The server re-reads the file on every call, which is how a grant
applies at once without a channel between processes. A missing file is an
empty list. A file a newer version wrote denies everything and is never
rewritten: the update fails and asks to update browser-recorder. A damaged
file denies everything and is moved to `clients.json.damaged-<time>` before
the next write. A file that cannot be read at all rejects. At most 50
clients are kept; a new client beyond that is denied and not stored, so a
misbehaving client cannot grow the file.

`<appDataRoot>/mcp/activity.jsonl` is append-only, one JSON entry per line.
Appending is concurrency-friendly; when the file passes 128 KiB the adapter
rewrites it with the newest 200 entries. Readers skip broken lines.

### D6. Concurrency and shutdown

Requests are answered as they finish, so `ping` is answered during a replay.
Only one replay runs per server process; another call gets a tool error. A
`tools/call` whose id is still running is refused with -32600, so one id
never maps to two calls. `notifications/cancelled` aborts the named call; its
response is dropped, as the spec asks. A cancelled call starts no browser:
the launch gets the call's signal through a spawner that refuses to spawn
once it is aborted. The transport splits stdin itself and holds at most about
one line: a line over 1 MiB is passed on cut to one character over the limit,
so the protocol answers a parse error, and the rest of it is skipped. When stdin ends or SIGINT/SIGTERM arrives, the session aborts
running calls and the server waits for them (each still answers, a replay as
cancelled), so the replay's profile copy is
deleted before the process exits with 0.

### D7. Headed by default, like the CLI

`replay_recording` takes `recording` (name or slug, resolved like the CLI),
`headless` (default false) and `timing` (`recorded` or `human`, default
`recorded`). `BROWSER_RECORDER_HEADLESS=1` still forces headless, which keeps
tests off screen.

### D8. TUI screen

`MCP` is a main-menu entry before `Quit`. The screen shows clients (status,
`read on` / `replay off`, last seen), as many of the newest activity entries
as the frame holds (up to 50 are loaded) and the keys. It reuses
the library's refresh timer to reload while shown, so a client that connects
appears without leaving the screen. `c` opens the connect instructions, built
from `process.execPath` and `<packageRoot>/dist/main.js`. Keys: `r` read, `p`
replay, `x` revoke, `f` forget, `c` connect, Esc back, `q` quit.

### D9. No "ask" mode in this change

DevBar can confirm a call because its window is always running. Here the MCP
process usually runs while the TUI is closed, so a confirmation would block
until a timeout with nobody to answer. A useful version needs a pending-call
queue in the app data folder and a TUI notification; it is a follow-up.

### D10. Version

No bump: this pull request is stacked on the one that introduces the
unreleased 0.3.0, a minor release that can carry this command too. (The first
draft bumped to 0.4.0; the review asked to keep 0.3.0.)

## Follow-ups

- Ask/confirm mode (D9).
- `cancel_run`/`get_run_status` with run ids, progress notifications.
- `notifications/tools/list_changed` when grants change, by watching the file.
- Typed inputs and outputs once workflows exist; dynamic per-workflow tools.
- Activity filters, retention setting and clearing from the TUI.
- Streamable HTTP transport with authentication (proposal, not before tests).

## Testing

Strict TDD per module. Domain and application modules have unit tests with
fakes; the Node adapters run against the scratch directory; composition is
tested with memory stores and a fake spawner; an e2e test builds the app,
spawns `browser-recorder mcp` with an isolated home and checks the handshake,
the denial, a granted listing and that stdout holds only JSON-RPC lines.
