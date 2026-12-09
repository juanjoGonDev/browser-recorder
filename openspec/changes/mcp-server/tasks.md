# Tasks: MCP server with a per-client permissions menu

Delivery: one pull request against `feat/recording-restart-pause`, at most 95
changed paths. Every task is RED, GREEN, triangulate, REFACTOR.

## 1. Protocol domain
1. [ ] `mcp-protocol.ts`: parse a line into request, notification, response or invalid; serialise results and errors; negotiate the version; build tool results.
2. [ ] `tool-catalog.ts` and `tool-arguments.ts`: the four tools and their argument validation.

## 2. Permissions and activity domain
3. [ ] `client-permissions.ts`: identify (pending on first sight, cap of 50), toggle, revoke, forget, access decision with reason, tolerant store parsing.
4. [ ] `activity-entry.ts`: entry serialising and tolerant parsing of the newest entries.
5. [ ] `connect-snippets.ts`: quoted command line per platform and the JSON entry.

## 3. Application
6. [ ] Ports: `recorder-tools.ts`, `mcp-storage.ts`, `line-transport.ts`.
7. [ ] `tool-handlers.ts`: list, describe, replay (one at a time, abortable), last run; lookup errors.
8. [ ] `tool-calls.ts`: unknown tool, permission gate with denial texts, argument errors, activity entry per call, result shaping.
9. [ ] `mcp-session.ts`: initialize, initialized, ping, tools/list, tools/call, cancelled, ordering rules, close.
10. [ ] `serve-mcp.ts`: concurrent answers, cancelled responses dropped, drain on input end.

## 4. Adapters
11. [ ] `node-client-store.ts`: read, update with re-read, atomic write, unreadable file denies.
12. [ ] `node-activity-log.ts`: append, bounded trim, newest entries.
13. [ ] `stdio-line-transport.ts`: lines from a readable, writes to a writable, close.

## 5. Run log reader
14. [ ] `summarize-run-log.ts` and `RunLogService.latestRun`: the newest readable `run.json` of a recording.

## 6. Composition and CLI
15. [ ] `create-mcp-services.ts`: `RecorderTools` over the library, `launchReplay`, `findRecording` and the run log, with redacted descriptions.
16. [ ] `mcp-wiring.ts`: stores in `<appData>/mcp`, stdio server with signals.
17. [ ] CLI: `mcp` command, usage text, `serveMcp` injection; `main.ts` wiring.

## 7. TUI
18. [ ] State, actions, intents, reducer and keymap for the MCP screen and menu entry.
19. [ ] `mcp-flow.ts`, controller, router and `AppServices.mcp` over `mcp-app-services.ts`.
20. [ ] `mcp-screen.ts` rendering, including the connect instructions and small terminals.

## 8. End to end, docs and closing
21. [ ] e2e: spawn the built `browser-recorder mcp` with an isolated home; handshake, denial, granted listing, stdout purity.
22. [ ] README section, SECURITY notes, AGENTS capability list, version 0.4.0.
23. [ ] Quality gate, self-review, merge the deltas into `openspec/specs`, archive.

## Apply notes
