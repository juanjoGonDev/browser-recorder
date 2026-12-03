# Design: Programmable browser automation workflows

## Architecture and invariants

Keep the existing hexagonal capability boundaries and composition root. TUI, CLI, REST and MCP use ports to the same workflow library and execution service. The generated script remains plain ESM importing only Patchright; compilation stays deterministic and pure. The parent owns browser planning, process lifecycle, cancellation and result parsing. Do not fork the runner for HTTP or MCP. Add dependencies only when justified, pinned and audited; explicitly reconcile AGENTS.md's Patchright-only runtime dependency rule if the MCP SDK is added.

### Persistence and compatibility

Use schemaVersion 3 with stable unique step IDs and a discriminated automation step union, retaining recording metadata, display, browser choice, original capture events and timing information. Convert v1/v2 linear events to action steps deterministically in memory; no write on load. Preserve the original events for inspection and editing provenance. Edited steps, not generated source, are authoritative for replay. Explicitly save through LibraryService and its keyed serializer; validate before any write, preserve the previous revision on failure and handle interrupted paired writes. Existing slugs and profile semantics stay intact. Export standalone editable JavaScript to a separate file, never overwrite generated script.mjs or import arbitrary JavaScript. Document downgrade behavior and migration backups.

Reuse existing Target and locator resolution including frames and tabs. A workflow contains a tree of ordered steps (action, wait, extract, set-variable, if, assert, return, screenshot), input/output field definitions and metadata. No goto-style arbitrary graph edges in the MVP. Validate each discriminant, field, ID, bounds, URL, type, reference and branch scope; reject invalid or unsupported definitions before writing or launching. Limit nesting, step count, data sizes and execution time. Use safe literal rendering, not eval or string expression execution.

### Editor

Add an EditorScreen and actions/reducers/intents/ports following the existing TUI architecture. Library opens the editor with a draft and explicit Save/Discard; edit, add, delete, move, duplicate, disable, undo/redo and inspect generated code. Render nested branches as an indented tree with stable IDs. Prompt before destructive changes; no implicit save on exit. Form fields adapt to the selected kind, support target selection, typed values and validation errors. Add a visual element picker using existing locator generation; never change a real browser profile. Test actions only in a prepared isolated browser session, with clear indication of side effects. Advanced JSON uses VISUAL/EDITOR or configured Windows fallback, safely spawned without shell interpolation; validate before accepting. A failed parse keeps the draft intact.

### Inputs, predicates, variables and outputs

Use typed JSON values (string, number, boolean, null, arrays and objects) with explicit variable/parameter references rather than string templating of source code. Input schemas define required/default values and bounds; unknown input fields fail validation. Secrets use environment or configured secret references, never literal request logs or generated output. Extractions include text, value, attribute, visibility, enabled state, count and HTML; support explicit list extraction and locale-aware numeric parsing. Missing required data is an error, optional missing data is null only when declared nullable. Limit HTML/list size and redact sensitive fields. Variables are per run; assignment, extraction and return are explicit; validate output schema. Return is terminal and may appear in branches; reject unreachable steps and undefined references (including joins with missing assignments). A workflow with no declared output succeeds with {}. Distinguish extraction/predicate errors from false business outcomes.

Predicates: exists, visible, enabled, text contains/equality/regex, URL match, variable equality, numeric comparison and bounded AND/OR/NOT. Define timeout and polling explicitly: isVisible alone is an immediate check, not a wait. Only expected absence after a bounded observation may produce false; navigation/browser failure or ambiguous locators are technical errors. Require page readiness before evaluating stock; where both available and unavailable indicators are absent, return an explicit unknown or fail according to the workflow contract. Assertions fail on false; ordinary conditions branch. Validate regex and avoid unbounded evaluation.

### Compilation, timing and progress

Generate recursive if/else blocks using the existing rendering primitives. Preserve recorded offsets and human timing for legacy linear workflows; edited workflows default to readiness-based waits and explicit pauses, without claiming legacy drift fidelity. Define per-branch timing or disallow recorded timing where ambiguous. Pre-register dialog/file chooser expectations immediately before the action that can trigger them, for the selected path only; remove unused handlers. Validate page IDs across control flow (including tabs opened in only one branch) and require explicit merge semantics. Record an alternate branch by replaying the prefix into a controlled session and attaching the captured segment, with confirmation before potentially side-effecting replay.

Replace monotonic-index inference with explicit per-ID start/end/skip/error events and branch decisions. Use pending/running/done/skipped/failed/cancelled states; cancellation must not mark unexecuted steps done. Keep compatibility with legacy progress markers while introducing a versioned protocol. A bounded validated ::output JSON message carries the final payload; reject malformed, duplicate or missing required result messages. Trust only the generated child protocol, not arbitrary page logs. Final success requires valid output, completion and successful child exit; discard partial outputs on failure. Extend ReplayProgress, parseProgressLine, runReplayCommand, views and shared ports. Human CLI output remains default. --json emits exactly one result document for controlled outcomes, logs to stderr, existing exit codes 0/1/2/130/143 retained. Inputs can be read from a JSON file/stdin (avoid exposing secrets in argv); do not conflict with cancellation stdin.

### Shared run result (version 1)

```json
{
  "schemaVersion": 1,
  "runId": "example-run",
  "slug": "check-product",
  "status": "succeeded",
  "durationMs": 4230,
  "output": {
    "available": true,
    "price": 49.99,
    "currency": "EUR"
  },
  "warnings": [],
  "error": null
}
```

On failure/cancellation output is null and error is a stable sanitized code/message (optional stepId); false is a successful business result. Queue/running metadata is separate from the terminal result. Never expose raw stderr, secret values or arbitrary page HTML unless expressly declared and allowed.

### REST server (selected remote execution approach)

`browser-recorder serve --host 127.0.0.1 --port 3030` is opt-in. Prefer Node HTTP adapter initially, with validated bounded JSON requests. API version via /v1 prefix; GET /health exposes only liveness. All other endpoints require bearer authentication, constant-time token verification, and explicit published-script allowlist. Bind loopback by default; container binds 0.0.0.0 explicitly on a private network; require TLS/reverse proxy for non-local access. No remote arbitrary source, file paths, browser executable, profile override, or shell commands. Restrict workflow URL inputs/redirects and browser egress to configured policy, including DNS rebinding/private/metadata endpoints; intentional LAN access requires explicit allowlists and container-level network controls. Treat browser content as untrusted. Default to approved ephemeral or dedicated managed profiles; never copy real browser profiles on remote execution. Separate credentials from recordings, redact logs, cap payload/result sizes, request rates, queue length and retention. Protect artifacts and resolve paths inside the configured root.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /health | Liveness |
| GET | /v1/scripts | Published script metadata and schemas |
| GET | /v1/scripts/:slug | Describe one published script |
| POST | /v1/scripts/:slug/run | Run with typed input |
| GET | /v1/runs/:id | Poll run or retrieve terminal result |
| POST | /v1/runs/:id/cancel | Request cancellation (idempotent) |

Start with bounded synchronous execution (200 with terminal result even for a business false or runtime failure; 400 invalid input, 401 auth, 404 unknown/unpublished, 409 conflicts, 429 capacity, 503 unavailable). Then support asynchronous execution using an explicit mode, returning 202 with run ID and poll URL. Cancellation and shutdown call the same runner, release the profile, and settle exactly once. Use per-profile exclusion plus global concurrency (default 1), bounded queue/deadline, idempotency keys scoped to script/input and caller with conflict detection, and revision snapshots so edits cannot alter in-flight runs. Serialize regeneration/launch or use immutable per-run artifacts. Retain bounded run metadata; persistence across restart is a follow-up, document restart semantics.

### n8n and deployment

Primary integration: Schedule Trigger -> HTTP Request -> Switch on status -> IF on output -> notification or error workflow. Example request: POST http://browser-recorder:3030/v1/scripts/check-product/run with bearer credentials and {"input":{"url":"https://example.com/product/123","maxPrice":50}}. n8n never needs Chromium installed or Execute Command enabled. Configure timeouts, retry only safe/idempotent requests, and deduplicate notifications on state changes. Async flow polls with bounded Wait steps. Supply a documented importable example without secrets.

Publish a non-root Docker image with bundled compatible Chromium/Patchright and required OS libraries; headless default, init/reaping, writable dedicated app-data volume and bounded shared memory/resources. Build and smoke-test linux/amd64 and linux/arm64 on actual compatible runners before claiming support; document limitations if the browser is unavailable on ARM64. Do not mount host browser profiles or Docker socket. Provide Compose example with private network and secret injection, healthcheck, no public port by default. Allow recording/import locally and copying a validated workflow bundle to the server through trusted deployment, without plaintext credentials.

### MCP

Add `browser-recorder mcp` as a stdio server first (stdout reserved for protocol), using a pinned official TypeScript SDK after compatibility/security review. Optional Streamable HTTP later with authentication, Origin validation, session isolation and same network policy. Tools: list_scripts, describe_script, run_script, get_run_status, cancel_run, validate_script (metadata/definitions without secrets). Reuse published workflow allowlist, typed inputs, result envelope and lifecycle; return structuredContent with outputSchema where supported, and textual fallback. A legitimate false is not a tool error. Distinguish protocol/tool errors from run results. Allow dynamic per-workflow tools only after schema and capability authorization; stable names and descriptions. Creation/update is a later opt-in permission with validation, preview and revision checks, never arbitrary code. Test actual MCP client handshake and tool calls; document LM Studio setup. No model or LLM dependency inside the runner.

### Follow-up boundaries

Later: bounded loops and switch, retry policy (only explicit safe/idempotent steps), reusable subflows with recursion limits, partial re-recording and breakpoints, secrets provider integration, HTTP response capture with redaction, history/change detection, alternate selectors with strict ambiguity handling, optional AI repair suggestions (review before applying), dynamic MCP tools, MCP editing, community n8n node. Design these incrementally; don't implement or expose unreviewed features. Preserve deterministic execution and offline operation.

### Testing and rollback

Use strict RED/GREEN/REFACTOR, pure domain tests, fixture pages and headless browser integration; never real profiles or credentials. Cover v1/v2 migration, round trips, editor undo/redo, all condition branches, timeout vs absence, dialog/file queue isolation, tab lifetimes, skipped progress, malformed protocol, output typing, failure/cancellation cleanup, concurrent locks, auth/SSRF/path traversal, server timeouts, n8n contract and MCP handshake. Verify quality, coverage and build before implementation PR completion. Revert proposal independently; runtime rollout must keep backward reading and provide backups before v3 writes.
