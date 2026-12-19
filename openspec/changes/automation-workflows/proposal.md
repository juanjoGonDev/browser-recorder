# Proposal: User-defined results and local automation server

## Intent

Let a recording or workflow declare what it must report: assertions (something
appears, has a text, matches, has a count) and extractions (a product price, a
list of values). Return those results through the CLI, MCP and a local HTTP
server so scripts, n8n and AI clients can act on them.

## Already delivered on main (out of scope)

This change originally also covered the workflow model. Main now implements it,
so it is referenced here and not re-specified:

- Versioned recordings (`schemaVersion` 2 and 3) with typed `inputs`, `if`,
  `pick-first` and `repeat` steps, conditions, dialog answers by page and
  ordinal: see `openspec/specs/automation-workflows` and
  `src/shared/domain/{recording,recording-event,condition,recording-inputs}.ts`.
- Typed inputs on the CLI (`--input`, `--input-file`/stdin) and over MCP:
  `src/cli/application/replay-inputs.ts`, `openspec/specs/cli`.
- Step editing with history and undo in the TUI (`src/tui`, including the JSON
  step composer) and over MCP (`get_recording`, `validate_recording`,
  `update_recording`, `undo_last_change`, `clone_recording`).
- A hand-written stdio MCP server with per-client permissions (`read`,
  `replay`, `edit`) and managed replay handoff (`src/mcp-server`,
  `docs/mcp-managed-replay.md`). The SDK question is closed: no SDK.
- Replay progress markers, the run log with redaction (`src/replay-run-log`),
  exit codes 0/1/2/3/129/130/143, and the encrypted client-certificate vault.

Dropped as obsolete: the v3 migration plan, the generic editor screen, branch
progress, the MCP transport and SDK review.

## Scope (new)

- `assert` and `extract` steps declaring results, built from a small set of
  general primitives: a locator target, a predicate or value source, optional
  transforms and a bounded wait. No site-specific code.
- A versioned result envelope, outcome model, redaction rules and exit code for
  assertions that came out false.
- `replay --json`, results in `replay_recording`/`get_last_run`, and a result
  schema per recording.
- Authoring in the TUI and over MCP.
- `browser-recorder serve`: an opt-in local HTTP server, a plain process.
- Docker image and Compose: optional packaging only, last in the task list.

## Decisions

- Results are steps in the existing event tree, so they work inside branches
  and repeat bodies and reuse progress, editing and history.
- Predicates are the existing `Condition`; no second predicate language.
- The server is a local CLI command first; n8n calls it over HTTP. Docker is
  never required, tested in CI as a prerequisite or documented as the default.
- No AI is needed to evaluate results; evaluation is deterministic.

## Capabilities

New: structured-results, automation-server. Modified: script-generation,
replay-run-log, cli, mcp-server, tui.

## Success criteria

- A recording replays unchanged when it declares no results; its file stays
  byte-identical.
- A user can add "price is visible" and "extract the price" to a recording and
  get `{"price": {"amount": 1234.56, "currency": "EUR"}}` from `1.234,56 €`.
- n8n can call the local server and tell a false assertion from an error.
- No typed value, password or URL query appears in any returned result.
