# Design: MCP clients understand workflow recordings

## Context

The owner reordered the stack so the MCP server (PR #28, `feat/mcp-server`)
comes after the editor and conditions (PR #29, `feat/recording-step-editor`)
and the three inputs slices (`recording-inputs`, `recording-pick-and-repeat`,
`editor-inputs-and-loops`). PR #28 keeps its design: a hand-written stdio
JSON-RPC server, per-client grants re-read on every call, one replay per
process, results built from the run-log builder so they are redacted by
construction, an activity log with a fixed vocabulary, and no remote listener.
PR #23 asks that editing be "a later opt-in permission with validation,
preview and revision checks, never arbitrary code", and that remote transport
wait for authentication. DevBar, the owner's reference, has a `config` scope
off by default with a warning when it is turned on; its read tools expose
definitions with secrets redacted.

## Task R: reconciliation on `feat/mcp-server` (PR #28)

Done on PR #28's own branch when it merges `feat/editor-inputs-and-loops`
(the top of the inputs stack), before this change starts. Only what the merge
forces:

1. Compile: `describeRecording` in `src/composition/mcp-recorder-tools.ts`
   walks `flattenSteps` and describes every kind through `describeStep`;
   collecting typed values for the redactor reads only literal fill values;
   any exhaustive switch over step kinds or run outcomes gains the new members.
2. Behavior: `RecorderTools.replay` passes no inputs, so a recording with a
   required input fails before launch with the resolver's message (it names
   inputs only), which the existing path turns into a tool error; a not-found
   run maps to the existing `replay-failed` code with its message.
3. Tests: the existing MCP suite stays green; two new cases (required input
   refused before a browser starts; a version 3 recording described in run
   order).

About 6 to 8 paths on PR #28; none count against this change.

## Permissions

`McpPermission` becomes `'read' | 'replay' | 'edit'`, `NO_GRANTS` gains
`edit: false`, and `grantsOf` reads it. A tool declares `permissions:
readonly McpPermission[]`; the gate in `tool-calls.ts` allows a call only when
every one is granted, and the denial names the missing ones. The file stays
version 1: `grantsOf` in older releases ignores unknown keys and drops `edit`
on their next write, which fails closed. Toggling `edit` on asks first, as
DevBar's config warning does; turning it off never asks.

| Tool | Permissions | Annotations |
| --- | --- | --- |
| `list_recordings`, `describe_recording`, `get_last_run`, `get_editing_guide` | read | read-only |
| `replay_recording` | replay | open world |
| `get_recording` | edit | read-only |
| `inspect_page` | edit, replay | open world, not idempotent |

`get_recording` needs `edit` and not `read` because it returns typed text that
`read` never revealed; the owner's consent for that is the edit grant.

## Workflow descriptions and inputs

`StepView` gains `depth`, `parent`, `branch` and `detail`; `describeStep`
already says what each kind does, conditions and sources included, and the
composition cleans it with the run-log cleaners. `RecordingDescription` gains
`schemaVersion`, `inputs` (declaration views; sensitive inputs never have a
default) and `inputSchema`, built by `input-schema.ts` (pure):

```json
{
  "type": "object",
  "additionalProperties": false,
  "properties": {
    "from": { "type": "string", "description": "First day to look for a slot. A day yyyy-MM-dd, today, +N or -N.",
              "pattern": "^(\\d{4}-\\d{2}-\\d{2}|today|[+-]\\d{1,4})$", "default": "+1" },
    "people": { "type": "integer", "minimum": 1, "maximum": 8, "default": 1 },
    "pin": { "type": "string", "writeOnly": true }
  },
  "required": ["pin"]
}
```

`replay_recording` gains `inputs` (an object; values are checked by the
resolver, not by the static schema). `ReplayRequest` gains `inputs`;
composition resolves them with the shared resolver and passes the resolved
values to `launchReplay`. The run result gains:

```json
{
  "inputs": { "from": "2027-02-01", "people": 2, "pin": "•••" },
  "steps": { "total": 9, "done": 6, "skipped": 2, "notRun": 1 },
  "skippedSteps": [3, 4],
  "error": { "code": "exhausted", "message": "Step 2 repeated 12 times and its condition never held.",
             "step": { "index": 2, "kind": "repeat", "target": "slot buttons" } }
}
```

`get_last_run` builds the same fields from `run.json` (slice 1 and 2 added
`inputs`, `iteration`, `pick` and `notFound` to it).

## Recording view (`get_recording`)

`recording-view.ts` (pure, mcp-server domain) turns a parsed recording, its
revision and the list of sensitive typed values into the view:

```json
{
  "slug": "book-dentist",
  "name": "Book dentist",
  "revision": "9f2c4e1a7b3d5e60",
  "schemaVersion": 3,
  "startUrl": "https://clinic.example/booking",
  "inputs": [ { "name": "from", "type": "date", "isRequired": false, "default": { "kind": "relative", "days": 1 } } ],
  "durationMs": 9400,
  "events": [
    { "index": 0, "kind": "goto", "offsetMs": 0, "pageId": "page1",
      "url": { "masked": "0/url", "preview": "https://clinic.example/booking" } },
    { "index": 1, "kind": "fill", "offsetMs": 900, "pageId": "page1", "isSensitive": true,
      "target": { "locator": { "kind": "label", "text": "PIN" }, "nth": null, "framePath": [], "description": "PIN" },
      "value": { "masked": "1/value" } },
    { "index": 2, "kind": "repeat", "offsetMs": 1800, "pageId": "page1", "until": { "...": "Condition" },
      "maxIterations": 12, "ifExhausted": "fail",
      "body": [ { "index": 3, "kind": "click", "...": "Next month" } ] }
  ]
}
```

Masking rules (D1 of the next change resolves them on update):

- a sensitive fill's `value` → `{ "masked": "<index>/value" }`;
- a URL (`goto`, `wait-for-url`, `page-opened`) with a query or fragment →
  `{ "masked": "<index>/url", "preview": "<origin><path>" }`; a URL template is
  returned as written (it holds placeholders, not values);
- any other string field containing a sensitive typed value (rare: a label
  that repeats a password) → `{ "masked": "<index>/<field path>" }`.

The tree keeps the file's key, `events`, and the durations, so the paths in
validation messages (`events[2].body[0].target`) point into exactly what the
client read and will send back. The revision is the first 16 hex characters of the SHA-256 of the same content
string the editor compares (`JSON.stringify` of the file as parsed), computed in
composition with `node:crypto`. Limits: 2000 steps and 900 KiB of JSON, under
the transport's 1 MiB line.

## Page inspection (`inspect_page`)

```json
{ "recording": "book-dentist", "stopBefore": 4, "inputs": { "from": "2027-02-01" },
  "timing": "recorded", "scope": { "kind": "css", "selector": ".calendar" } }
```

- Generation: `generateScript(recording, { stopBefore })` renders the steps as
  usual and, at step `stopBefore`, right after its `rt.mark`, emits
  `await rt.inspect(pageN, scope); return;` so the step itself never runs.
  `inspect-prelude.ts` holds `rt.inspect` and is emitted only in that variant.
- Capture, inside the child: `url` (origin and path), `title` (200 chars),
  `snapshot` from `locator.ariaSnapshot()` on the scope or `body`, with the
  value part of every `textbox`, `combobox`, `searchbox` and `spinbutton` line
  removed, cut to 16 KiB and 400 lines; `candidates`: up to 50 visible
  elements inside the scope that are interactive or carry `data-*` attributes,
  each with tag, role, accessible name, text (80 chars), five `data-*`
  attributes, `disabled`, and suggested locators (test id, role and name,
  label, text, `css` by a `data-*` attribute or by class) with
  `locator.count()`; `groups`: up to 20 selectors (`tag.class` or
  `tag[data-x]`) shared by three or more visible siblings, with counts and
  three sample texts. One `::inspect <json>` line, at most 64 KiB, then exit 0.
- Fallback: if `ariaSnapshot` is missing in the pinned Patchright, the prelude
  walks the scope itself (role from the element and ARIA attributes, name
  from `aria-label`, `aria-labelledby` or text) to the same limits.
- Parent: `parse-progress-line.ts` reads `::inspect` into a bounded message;
  composition runs the variant through `launchReplay` with headless forced, no
  run folder (no run log, no evidence, so `get_last_run` is unchanged), the
  same cancellation and the same one-replay-per-process slot; every text passes
  the run-log redactor built from typed values and supplied string inputs, and
  `sanitize`. A missing step, a skipped branch (`::skip` covering it) or a
  failure before it is a result with `isReached: false` and the reason
  (`isReached`, not `reached`: booleans start with `is`).
- The script file is written next to the recording's own script, as
  `inspect-<random>.mjs`, and deleted when the run settles; scripts older than
  an hour left by a killed process are swept before the next write. Apply
  reconciliation: the `<appData>/mcp/inspect/` location of the first design
  cannot work, because an ES module resolves `patchright` from its own
  location and only the recording's folder reaches the package's
  `node_modules`. The result carries no page title.

Side effects: every step before `stopBefore` runs for real. The description
says so, and the permission needs both `edit` and `replay`.

## The guide

`editing-guide.ts` is a constant Markdown text (about 12 KiB) assembled from
sections: the step model with one JSON example per kind; predicates and
candidate checks; date formats and the day grammar; inputs, sources and
templates; `pick-first` and `repeat` with limits and the not-found outcome;
masked placeholders and revisions (for the next change); the workflow
(`describe_recording` → `get_recording` → `inspect_page` → change →
`replay_recording`); locator practice. `step-schemas.ts` holds JSON Schema
`$defs` (Step, Predicate, CandidateCheck, Target, Locator, InputDeclaration,
FillValue, Masked) used by `get_recording`'s output schema and, next, by the
update tools' input schemas. A test checks that every step kind of
`RecordingEvent` appears in both, so the guide cannot fall behind the model.
`get_editing_guide` is a tool, not an MCP prompt or resource, because tools
are the one capability every client the owner uses supports; resources are a
follow-up.

Server instructions become: "... Refer to a recording by name or slug. Before
changing a recording, call get_editing_guide. Without the Edit permission,
results never contain typed values, passwords or URL queries; get_recording
(Edit) shows typed text but never passwords, sensitive inputs or URL
queries."

## Architecture

| Layer | Module | Change |
| --- | --- | --- |
| mcp-server/domain | `client-permissions.ts` | `edit` grant |
| mcp-server/domain | `tool-catalog.ts`, `insight-tools.ts` | permissions lists; three new definitions |
| mcp-server/domain | `tool-arguments.ts` | `inputs`, `stopBefore`, `scope`, `timing` |
| mcp-server/domain | `recording-view.ts`, `input-schema.ts`, `step-schemas.ts`, `editing-guide.ts` | new, pure |
| mcp-server/domain | `activity-entry.ts` | inspect summaries (`step 4 reached`) |
| mcp-server/application | `tool-calls.ts`, `tool-handlers.ts`, `insight-handlers.ts`, `mcp-session.ts`, `ports/recorder-tools.ts` | gate, handlers, instructions, port |
| script-generation/domain | `generate-script.ts`, `inspect-prelude.ts` | `stopBefore` variant |
| replay/domain | `parse-progress-line.ts` | `::inspect` |
| composition | `mcp-recorder-tools.ts`, `mcp-inspect.ts`, `mcp-wiring.ts` | wiring, revision hash, inspect run |
| tui | `mcp-screen.ts`, `reduce-mcp.ts`, `keymap.ts`, `app-state.ts`, `mcp-flow.ts` | `e` with confirmation |

## Security

- `edit` is off for every client and asks before it turns on; `inspect_page`
  needs `replay` too. Remote transport stays off; no tool runs code a client
  sends: `scope` is a `Locator` value rendered through `renderTarget`.
- Masking happens in the domain view, from the parsed recording, before
  anything is serialized; tests feed recordings with passwords, sensitive
  inputs and tokens in URLs and assert the JSON text never contains them.
- Inspection output is bounded at the child and at the parent, field values
  are stripped from the snapshot, and every text is redacted and sanitized.

## Timing and progress

Replay inputs change nothing in timing. An inspection uses the chosen timing
(`recorded` by default) and the same progress parsing; it reports only its
result, not progress notifications (a follow-up for long inspections).

## File forecast

About 58 changed paths against `feat/mcp-server` after task R: 26 source, 23
tests, 9 docs. The list is in tasks.md.

## PR #23 tasks advanced (none completed in full)

- "- [ ] Add stdio server using shared services with list/describe/run/status/
  cancel/validate tools and structured schemas." (describe and run with typed
  inputs and schemas)
- "- [ ] Test client handshake, valid/invalid input, permissions, false
  business results and cancelled/failed runs." (valid and invalid input, the
  not-found result, the two-grant permission)
- "- [ ] Specify dynamic MCP tools, optional editing permissions, reviewable AI
  selector repair and community n8n node." (the optional `edit` permission;
  inspection as the base for selector repair)

## Follow-ups

- MCP resources for the guide and recordings; prompts.
- Progress notifications for long replays and inspections.
- Dynamic per-recording tools with their input schemas.
- An ask-first mode for `inspect_page` once a pending-call queue exists.
