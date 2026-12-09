# Tasks: MCP server with a per-client permissions menu

Delivery: one pull request against `feat/recording-restart-pause`, at most 95
changed paths. Every task is RED, GREEN, triangulate, REFACTOR.

## 1. Protocol domain
1. [x] `mcp-protocol.ts`: parse a line into request, notification, response or invalid; serialise results and errors; negotiate the version; build tool results.
2. [x] `tool-catalog.ts` and `tool-arguments.ts`: the four tools and their argument validation.

## 2. Permissions and activity domain
3. [x] `client-permissions.ts`: identify (pending on first sight, cap of 50), toggle, revoke, forget, access decision with reason, tolerant store parsing.
4. [x] `activity-entry.ts`: entry serialising and tolerant parsing of the newest entries.
5. [x] `connect-snippets.ts`: quoted command line per platform and the JSON entry.

## 3. Application
6. [x] Ports: `recorder-tools.ts`, `mcp-storage.ts`, `line-transport.ts`.
7. [x] `tool-handlers.ts`: list, describe, replay (one at a time, abortable), last run; lookup errors.
8. [x] `tool-calls.ts`: unknown tool, permission gate with denial texts, argument errors, activity entry per call, result shaping.
9. [x] `mcp-session.ts`: initialize, initialized, ping, tools/list, tools/call, cancelled, ordering rules, close.
10. [x] `serve-mcp.ts`: concurrent answers, cancelled responses dropped, drain on input end.

## 4. Adapters
11. [x] `node-client-store.ts`: read, update with re-read, atomic write, unreadable file denies.
12. [x] `node-activity-log.ts`: append, bounded trim, newest entries.
13. [x] `stdio-line-transport.ts`: lines from a readable, writes to a writable, close.

## 5. Run log reader
14. [x] `summarize-run-log.ts` and `RunLogService.latestRun`: the newest readable `run.json` of a recording.

## 6. Composition and CLI
15. [x] `mcp-recorder-tools.ts`: `RecorderTools` over the library, `launchReplay`, `findRecording` and the run log, with redacted descriptions.
16. [x] `mcp-wiring.ts`: stores in `<appData>/mcp`, stdio server with signals.
17. [x] CLI: `mcp` command, usage text, `serveMcp` injection; `main.ts` wiring.

## 7. TUI
18. [x] State, actions, intents, reducer and keymap for the MCP screen and menu entry.
19. [x] `mcp-flow.ts`, controller, router and `AppServices.mcp` over `createMcpAppServices` in `mcp-wiring.ts`.
20. [x] `mcp-screen.ts` rendering, including the connect instructions and small terminals.

## 8. End to end, docs and closing
21. [x] e2e: spawn the built `browser-recorder mcp` with an isolated home; handshake, denial, granted listing, stdout purity.
22. [x] README section, SECURITY notes, AGENTS capability list, version 0.4.0.
23. [x] Quality gate, self-review, merge the deltas into `openspec/specs`, archive.

## Apply notes

- Commits, in order: a5a4982 docs, e17a335 domain, c557136 application,
  e12d4a5 adapters, bd56f7d run log reader, 2c77b6c recorder tools, b1e8e28
  TUI screen and wiring, 0dcacf3 CLI and e2e, 18f4d57 docs and version,
  b59602c grants lock.
- Task 15 is `src/composition/mcp-recorder-tools.ts`; task 19's TUI service is
  `createMcpAppServices` in `mcp-wiring.ts`, next to the server it shares the
  files with, which saved one path.
- `CliDeps.serveMcp` and `CliAppDeps.serveMcp` are optional: seven existing
  test files build CLI deps for replays only. Without it, `mcp` fails with
  "The MCP server is not available here." (exit 1). `main.ts` always wires it.
- `mcp` refuses `-r`, `-d` and `--headless`: each replay call carries its own
  `headless` and `timing`, and a silently ignored option would mislead.
- Reconciled with the design: a closed session still answers the calls it was
  running (a replay as cancelled), so the server flushes them before exiting;
  only `notifications/cancelled` drops an answer. The screen shows grants as
  `read on` / `replay off` and as much activity as fits (D8 said 8 entries).
- Self-review finding, fixed in b59602c: the server (on `initialize`) and the
  TUI both rewrite `clients.json`, and a per-process queue could not stop one
  from writing back a grant the other had just revoked. A lock file now orders
  them; a lock older than 5 s is taken over. The activity log keeps no such
  lock: a cross-process trim can lose an entry, which is acceptable for a log.
- TDD: every module had a failing test first except `client-permissions.ts`,
  whose tests were written right after its first draft and then extended
  RED-first. The e2e test was written after the CLI wiring, as verification.
- Gate on the final tree: typecheck, lint:strict, format:check, deadcode,
  deps:check and build pass; 4766 unit tests pass; the touched integration
  tests (run log store, app services) and the MCP e2e pass. The full
  real-browser suite was not run.
