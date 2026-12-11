# Implementation plan

Struck-through tasks are done and annotated tasks are partial, each with the pull request that delivered it; the rest are pending. Use strict TDD and dependency boundaries. Each work package may be a commit group; deliver one implementation PR unless the owner directs otherwise. Do not mark tasks done without evidence.

## 1. Contracts and structured results
- [ ] Freeze versioned workflow and result contracts; add exhaustive parser/validator and v1/v2 migration tests. — partial in [#30](https://github.com/juanjoGonDev/browser-recorder/pull/30): v3 workflow contract without the result contract
- [ ] Implement typed input, variable, extract, set, assert, return and screenshot steps; preserve standalone generated ESM. — partial in [#32](https://github.com/juanjoGonDev/browser-recorder/pull/32): typed inputs only; no variable, extract, set, assert, return or screenshot steps
- [ ] Extend child protocol, ReplayProgress and views with bounded typed output; validate completion and failure semantics.
- [ ] Add CLI --json and typed input via file/stdin; keep human output and exit codes backward compatible. — partial in [#32](https://github.com/juanjoGonDev/browser-recorder/pull/32): typed input via --input and --input-file/stdin; no --json output
- [ ] Add headless fixture tests for stock true, stock false, unknown, missing data, bad input, cancellation and malformed output.

## 2. TUI editor
- [ ] Add draft editor state, forms and actions: add/edit/delete/move/duplicate/disable, undo/redo, validate/save/discard. — partial in [#30](https://github.com/juanjoGonDev/browser-recorder/pull/30): no duplicate, disable or redo
- [ ] Add generated source preview, separate export and external JSON editor with platform fallback.
- [ ] Add locator picker, scoped test-step session and editable inputs/outputs; test side-effect warnings and rollback on invalid edits. — partial in [#36](https://github.com/juanjoGonDev/browser-recorder/pull/36): editable inputs only; no locator picker, scoped test step or outputs
- [ ] Add migration/persistence and concurrent revision checks; verify older recordings still replay.

## 3. Conditional paths
- [ ] ~~Implement predicates, composition and bounded observation, recursive if/else and branch-safe references.~~ — done in [#30](https://github.com/juanjoGonDev/browser-recorder/pull/30)
- [ ] ~~Generate branch-aware hooks and validate dialog/file chooser expectations and page lifetimes.~~ — done in [#30](https://github.com/juanjoGonDev/browser-recorder/pull/30)
- [ ] Add explicit stable-ID progress markers and skipped states; add readiness timing for edited workflows. — partial in [#30](https://github.com/juanjoGonDev/browser-recorder/pull/30): skip markers without readiness timing for edited workflows
- [ ] Add branch recording from replayed prefix with confirmation; test both branches, nested conditions and cancellation.

## 4. REST server and n8n (primary remote execution)
- [ ] Add application execution service shared across CLI, TUI, REST and future MCP.
- [ ] Add serve command, loopback defaults, authentication, published allowlist and request/result validation.
- [ ] Implement health, script discovery/description and synchronous run; test all status/error contracts.
- [ ] Add deadlines, cancellation, global/per-profile limits, immutable revision snapshots and idempotency.
- [ ] Add asynchronous run/poll/cancel and bounded retention; test cleanup on abort, timeout and shutdown.
- [ ] Enforce URL/redirect/egress policy, path confinement, secret redaction, rate and size limits.
- [ ] Build hardened Docker image and Compose example; verify amd64/arm64 headless smoke tests before claiming support.
- [ ] Document n8n Schedule Trigger + HTTP Request + output routing, including importable workflow and error/deduplication behavior.

## 5. MCP
- [ ] ~~Review SDK, dependency policy and version; pin and audit dependency if adopted.~~ — done in [#28](https://github.com/juanjoGonDev/browser-recorder/pull/28)
- [ ] Add stdio server using shared services with list/describe/run/status/cancel/validate tools and structured schemas. — partial in [#41](https://github.com/juanjoGonDev/browser-recorder/pull/41): no dedicated status or cancel tools
- [ ] Test client handshake, valid/invalid input, permissions, false business results and cancelled/failed runs.
- [ ] Document LM Studio usage and security; evaluate authenticated Streamable HTTP as optional extension.

## 6. Follow-up proposals (not MVP implementation commitments)
- [ ] Specify partial re-recording, breakpoints, switch, bounded loops, retry and reusable subflows. — partial in [#34](https://github.com/juanjoGonDev/browser-recorder/pull/34): only bounded loops; the rest is not specified
- [ ] Specify secret providers, list/HTTP extraction, alternate locators and run history/change detection.
- [ ] Specify dynamic MCP tools, optional editing permissions, reviewable AI selector repair and community n8n node.

## 7. Reconciliation and quality
- [ ] Reconcile OpenSpec requirements, design and apply-progress; update README/SECURITY and dependency rules intentionally.
- [ ] Run pnpm quality, pnpm test:coverage and pnpm build; record actual results.
- [ ] Review release impact and bump only for runtime changes according to repository policy.
