# Design: User-defined results and local automation server

Frozen contracts below win over the specs if they disagree; record any
reconciliation in the apply-progress notes.

## Architecture and invariants

- Hexagonal, as AGENTS.md: pure `domain/`, use cases and `ports/` in
  `application/`, IO in `adapters/`. Features never import each other; only
  `src/main.ts` and `src/composition/` wire them.
- The generated script stays plain ESM importing only Patchright. Result
  evaluation runs inside the script (a new `result-prelude`, like
  `condition-prelude`); the parent only validates and folds markers.
- Patchright stays the only runtime dependency. The HTTP server uses
  `node:http`; no framework and no MCP SDK.
- Reuse, do not re-specify: `Target`/`Locator` (`shared/domain/locator.ts`),
  `Condition`/`Predicate` and their bounded observation
  (`shared/domain/condition.ts`, `condition-prelude.ts`), `ValueSource`,
  `DateFormat`, input references, the run log redaction
  (`replay-run-log/domain/redact-values.ts`, `redact-url.ts`) and the
  `RecorderTools` port of the MCP feature.

## Results are steps

Two new `RecordingEvent` kinds, observational and side-effect free:

```ts
type AssertStep = Base<'assert'> & {
  name: ResultName;            // INPUT_NAME_PATTERN (shared), unique in the recording
  condition: Condition;        // existing predicate + windowMs
  onFalse: 'continue' | 'stop';
};
type ExtractStep = Base<'extract'> & {
  name: ResultName;
  target: Target;
  source: ExtractSource;       // text | value | attribute(name) | count | exists
  multiple: { maxItems: number } | null;   // null: one element, else a list
  transforms: readonly Transform[];        // at most 4, applied in order
  type: 'string' | 'number' | 'boolean' | 'money' | 'date';
  isRequired: boolean;         // default true
  windowMs: number;            // default DEFAULT_WINDOW_MS, max MAX_WINDOW_MS
};
type Transform =
  | { kind: 'trim' } | { kind: 'collapse-whitespace' } | { kind: 'lowercase' }
  | { kind: 'match'; pattern: string; group: number }  // MAX_PATTERN_LENGTH
  | { kind: 'number'; locale: NumberLocale }
  | { kind: 'money'; locale: NumberLocale;
      currency?: IsoCurrency; symbols?: Record<string, IsoCurrency> }
  | { kind: 'boolean' }
  | { kind: 'date'; formats: readonly DateFormat[] };

type NumberLocale = {
  decimal: '.' | ',';
  group: '.' | ',' | ' ' | "'" | '';   // same enum for number and money
};
```

- `ResultName` reuses the exported `INPUT_NAME_PATTERN` of
  `src/shared/domain/recording-inputs.ts`. The private copy in
  `src/script-generation/domain/inputs-prelude.ts` must not be duplicated a
  third time: that module (and the result prelude) receive the pattern source
  from the shared value when the script is generated.
- `boolean` accepts, after trim and lowercase, `true|yes|on|1` and
  `false|no|off|0`; anything else is `parse-failed`.
- `date` outputs ISO 8601 `YYYY-MM-DD` (date only; a format with time gives
  `YYYY-MM-DDTHH:mm:ss` without zone).
- Primitive set = locator target + predicate/source + transforms + wait. Any
  site is described by data; there is no per-site code and no `eval`.
- `count` and `exists` sources and `onFalse` cover "check it appears".
- The step tree, `flattenSteps`, offsets, page IDs, tab-order rules and the
  progress markers apply unchanged. A result in a branch not taken or a repeat
  body that never ran is `skipped`; inside a repeat the last iteration wins.
- Names are unique across the whole tree, so a result has one stable key.
- Schema: `schemaVersion` 4 only when a recording holds an `assert` or
  `extract` step, so older releases refuse it (same trick as 3 for conditions).
  Recordings without results keep their version and are byte-identical.
  Reading stays backward compatible (2, 3, 4); unknown future versions are
  refused by the existing loader.
- Money rules use `locale`: `1.234,56 €` with `decimal ','`, `group '.'` gives
  `{ amount: 1234.56, currency: 'EUR' }`. The currency comes from the declared
  `currency`, else from the symbol map (defaults `€`→EUR, `£`→GBP, `¥`→JPY; `$`
  has no default because it is ambiguous), else the transform fails with
  `ambiguous-currency`. Amounts use a finite double; more than 15 significant
  digits fails.
- The parsing logic lives in the prelude only (the script is standalone). Tests
  execute the prelude with a shared conformance table (input text, transform,
  expected value or error code); the domain validates shapes, never re-parses.

## Evaluation during replay

- An `assert` or `extract` runs at its position, on its step's page, after the
  previous step settled. It never clicks, types, scrolls or navigates.
- Wait: poll every `CONDITION_POLL_MS` until the element exists (extract) or
  the condition is decided (assert), at most `windowMs`. For `count` the
  window is a single wait for the target to be attached or the window to end;
  the count is then read once, so a still-growing list is not awaited. `isVisible`-style
  immediate checks are not a wait: the window is explicit.
- Outcomes per result (frozen):

| Result | Status | Meaning | Run effect |
| --- | --- | --- | --- |
| assert | `passed` | condition held within the window | none |
| assert | `false` | healthy page, expected state absent after the window | run succeeds; `stop` skips the remaining steps |
| extract | `ok` | value read and parsed | none |
| extract | `missing` | optional extract, element absent after the window | value `null`, run succeeds |
| extract | `not-found` | required extract, element absent after the window | run fails, exit 1 (`error.code` `not-found`) |
| any | `error` | page closed, ambiguous locator, password field, parse or limit failure | run fails, exit 1, stable `code` |
| any | `skipped` | step did not run | value `null` |

- `multiple: null` with more than one match is `error` `ambiguous-locator`; it
  never picks the first silently.
- A result's name inside a `repeat` is reported once: the last iteration that
  ran wins; a repeat that never ran gives `skipped`.
- To assert on an extracted value, use an `assert` whose `number`/`text`
  `Condition` predicate takes a result reference `{ result: name }` as its
  subject (evaluated in the script from the already settled result; a
  `skipped` or null subject makes the assertion `error` `missing-subject`).
  Example: price below 1500 -> `predicate: { kind: 'number', subject: { result: 'price' }, op: 'lt', value: 1500 }`.
- A false assertion is a business answer, not a technical error. A closed page
  or a navigation error is never `false`. A text that is found but does not
  parse (`N/A`) is `error` with code `parse-failed`, never `missing`.
- Error codes: `parse-failed`, `ambiguous-currency`, `ambiguous-locator`,
  `sensitive-source`, `limit-exceeded`, `page-closed`, `missing-subject`,
  `not-found`. A failure with no specific cause still settles the result: a
  read timeout is `not-found`, anything else is `parse-failed`.
- A number text must hold exactly one number. A sign before it (or before its
  currency symbol) is kept, a leading decimal mark and U+2019 as apostrophe
  group mark are accepted; parentheses, trailing or ambiguous dashes and
  several numbers are `parse-failed`. Two different currency symbols without a
  declared `currency` are `ambiguous-currency`.
- `multiple` is refused with a `count` or `exists` source.
- URL attributes (`href`, `src`, `action` and similar) lose query and fragment
  even when the address is relative.
- A cancelled run prints the results already settled before closing.
- Limits: string 2000 chars, list `maxItems` at most 100, the whole result set
  16 KiB (`MAX_RESULTS_JSON_BYTES`); excess is `limit-exceeded`.

## Protocol and run log

- The script prints one `::result {json}` line per result, next to the
  existing `::nav`, `::request`, `::block` and `::evidence` markers.
  `run-markers.ts` parses it with the same strict style: bounded size, name
  must be declared by the recording, one marker per name per attempt, known
  status/code, value matching the declared `type`. Anything else is dropped and
  logged as a warning; a page's own output is never trusted as a marker.
- Results fold into `RunObservations` (pure `observe`), then into the run log
  (`run.json`; `RUN_LOG_VERSION` goes from 1 to 2, which widens the `version`
  literal type and the reader, with `results` optional; version 1 stays
  readable). Cancelled and failed runs keep the results already settled, marked
  `partial`.

## Result envelope (version 1)

One shape for CLI `--json`, MCP and HTTP. The envelope type and its pure
builder live in `src/shared/domain/` (shared kernel); features never import
each other, so the builder is not in `replay`. The run log feature persists
the settled results; composition feeds them to the builder:

```json
{
  "resultsVersion": 1,
  "runId": "2026-12-19T10-00-00-check-product",
  "slug": "check-product",
  "status": "succeeded",
  "durationMs": 4230,
  "results": [
    { "name": "isAvailable", "kind": "assert", "stepIndex": 7,
      "status": "passed", "value": true },
    { "name": "price", "kind": "extract", "stepIndex": 8,
      "status": "ok", "type": "money",
      "value": { "amount": 1234.56, "currency": "EUR" } },
    { "name": "sizes", "kind": "extract", "stepIndex": 9,
      "status": "ok", "type": "string", "value": ["S", "M", "L"] }
  ],
  "output": { "isAvailable": true, "price": { "amount": 1234.56, "currency": "EUR" }, "sizes": ["S", "M", "L"] },
  "error": null
}
```

- `status` is the existing `succeeded | failed | cancelled`. `output` is the
  flat `name → value` map (null for skipped, missing and errored). `error` is
  `{ code, stepIndex, message }` with the existing sanitised failure text.
- A list is an array of the declared `type`; one unparseable item fails the
  result, it is never silently dropped.
- Examples of steps (data, not code):
  - Assert an element appears: `{ "kind": "assert", "name": "isAvailable",
    "condition": { "predicate": { "kind": "element", "target": <Target>,
    "state": "visible" }, "windowMs": 5000 }, "onFalse": "continue" }`.
  - Extract a price: `{ "kind": "extract", "name": "price", "target": <Target>,
    "source": { "kind": "text" }, "transforms": [{ "kind": "money",
    "decimal": ",", "group": "." }], "type": "money" }`.
  - Extract a list: same with `multiple: { "maxItems": 20 }` and a `trim`
    transform; the target's `nth` is `null`.

## Redaction (AGENTS.md MCP rule)

- Every string in a result, in the envelope and in the log, goes through the
  run log redactor with the run's typed values: a match is replaced by the
  masked placeholder. URL-looking strings lose their query and fragment.
  `error.message` passes through the same redactor.
- The redactor stays in `replay-run-log` and runs once, when the run log is
  built. CLI, MCP and HTTP read that redacted output (handed over by
  `src/composition/`), so there is no `ResultRedactor` port and no feature
  imports another.
- Secret values for result strings are the literal text of sensitive fills,
  the values of inputs declared sensitive and the values (supplied or default)
  of inputs a sensitive fill references, directly or through a template.
- Coincidental matches: only string values are masked, and only when they
  contain a typed value flagged secret (password or `isSensitive`) of length at
  least `MIN_REDACTED_LENGTH` (4). A number or money amount equal to a typed PIN
  is not masked (the digits are a business value, and masking a number would
  break its type); the rule is documented as a known limit. Short typed values
  never mask.
- A parsed `number`/`money`/`boolean`/`date` value is never rewritten: it is
  validated by type, so it cannot carry free text.
- An extract whose element is a password field, or whose `value` source reads a
  field the recording flagged `isSensitive` (or its `value` attribute), is `error` `sensitive-source`; password-field values are never extractable by any source.
- Result names, types and declared step shapes are safe to describe; compared
  literals and typed values never appear in `describe_recording`, errors,
  stderr or the HTTP body, as today.
- Page HTML and raw stderr are never part of an envelope.

## CLI

- `browser-recorder replay <name|slug> --json`: stdout holds exactly one
  envelope for any controlled outcome (success, failure, not-found, cancel);
  step lines, warnings and the failure summary go to stderr. Human output stays
  the default and gains a `results` block (`price  1234.56 EUR`).
- Exit codes: 0, 1, 2, 3 (recording or pick-first not found, see
  `src/cli/domain/exit-code.ts`), 129, 130 and 143 keep their meaning. A required
  extract that is not found is a result failure and exits 1, never 3. New: **4**
  when the run succeeded but at least one assertion is `false`; add it as a
  `CliOutcome` kind `assertion-false`. Failure wins over 4. `--json` never
  changes an exit code, so `--json` with `onFalse: 'stop'` still exits 4. The help text lists 4.
- Typed inputs keep their existing path (`--input`, `--input-file`/stdin).

## MCP

- `RecorderTools.schemaVersion` (`recorder-tools.ts`, `recording-view.ts`) and
  the schemas in `step-schemas.ts`, `condition-schemas.ts`, `insight-tools.ts`
  and `tool-catalog.ts` widen from `2 | 3` to `2 | 3 | 4` and gain the two
  step kinds.
- Existing tools gain data, no new tool needed for reading:
  `replay_recording` and `get_last_run` return the envelope fields next to the
  existing replay result; `describe_recording` lists result names, kinds and
  types (never literals); `get_recording` shows steps with masked literals.
- Authoring uses the existing `get_editing_guide`, `validate_recording` and
  `update_recording` (permission `edit`, revision check, undo). The guide
  documents `assert` and `extract` with the examples above. Strict validation
  rejects unknown fields, duplicate names, bad regex, out-of-range windows.
- `inspect_page` already inspects pages for locators; the guide tells a client
  to inspect first, then add an `extract` using the returned locator.
- A false assertion, `missing` and `not-found` are successful calls whose
  result says so; only starting the run can be a tool error, as today.
- Output schemas are extended; unknown additional fields stay forbidden.

## TUI authoring

- The step composer (`a`) already accepts any event JSON through the loader; it
  gains `assert` and `extract` for free once the loader knows them.
- Add typed forms next to the condition form: kind picker (assert/extract),
  name, target locator typed by hand (picking from the targets of other steps
  is not built), source, transform slots (with a money/number preset by
  locale), required, window; the type follows the last transform. A field left
  as shown keeps the stored data, including what the form cannot express. The form validates through the loader and shows an inline error.
- The step tree labels results (`extract price (money)`); the recording
  summary lists declared results. History/undo and Save already apply.
- A "try it" preview replays the steps before the selected one, with their
  side effects, in an isolated headless session, and prints the status and a
  redacted value. It never changes a real profile, and Esc or quitting cancels
  it and waits for its browser and files to be removed.

## Local automation server

`browser-recorder serve [--host 127.0.0.1] [--port 3030] [--publish <slug>...]`
is a plain foreground process (Ctrl+C or SIGTERM to stop). Docker is never
required.

- New feature `src/automation-server/`: `domain/` (routes, request and response
  validation, auth decision), `application/` (use cases, ports `PublishedRuns`
  and `Clock`), `adapters/` (`node:http` and the environment token reader). Composition implements
  `PublishedRuns` over the same replay service as the CLI and MCP; one runner,
  no fork.
- Auth: a bearer token read from `BROWSER_RECORDER_SERVER_TOKEN` or a token
  file, never argv; constant-time comparison; no token means the server refuses
  to start. Only `/health` is open. Loopback by default; any other host needs an
  explicit flag and the docs require TLS in front.
- Published allowlist: only slugs passed to `--publish` (or listed in a config
  file in the app-data folder) can run. No source, paths, browser executable or
  profile override from the client. Always headless, and managed profiles only;
  never a copy of a real profile.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /health | liveness only |
| GET | /v1/scripts | published slugs, inputs and result schema |
| GET | /v1/scripts/:slug | describe one |
| POST | /v1/scripts/:slug/run | run with `{ "input": {...} }`, returns the envelope |

- Synchronous first: 200 with the envelope for any terminal run, including a
  false assertion and a failed run; 400 invalid input, 401, 404 unknown or
  unpublished, 409 busy, 413 too large, 429 capacity, 503 unavailable. Capacity
  is one run at a time by default with a bounded wait, matching the MCP rule.
- Asynchronous mode (`202`, `GET /v1/runs/:id`, `POST /v1/runs/:id/cancel`) is
  a later task with bounded retention; cancel and shutdown call the same runner
  and settle exactly once.
- Hardening: Host, Origin and token are checked before any body is read; body
  and result caps, request rate limit, deadline per run, no secrets in logs.
  A caller input cannot change the origin of a URL, because a URL template
  writes its origin literally and it is checked again once filled. Redirects
  are not restricted: recordings legitimately follow them (sign-in). TLS is the
  reverse proxy's job.
- n8n: Schedule Trigger → HTTP Request to `http://127.0.0.1:3030/v1/scripts/
  check-product/run` with the bearer credential → IF on `output.isAvailable`
  or Switch on `status`. n8n needs neither Chromium nor Execute Command when the
  server runs next to it.

## Docker (optional packaging)

A non-root image with the bundled Chromium and a Compose example are provided
last, as convenience for people who prefer containers. Nothing else depends on
them: no task before it needs Docker, CI does not require it, and platform
support is claimed only after a smoke test on that platform. Never mount host
browser profiles or the Docker socket.

## Testing

Strict RED/GREEN/REFACTOR, headless only, fixtures from `tests/fixtures`, no
real profiles, keystore or credentials. Cover: loader (valid, duplicate name,
bad regex, version 4 only with results, byte-identical when none), the shared
transform conformance table (`1.234,56 €`, `$1,299.00` with and without
currency, `N/A`, list with one bad item), wait and window, every outcome row,
marker parsing (oversize, duplicate, undeclared, wrong type), redaction of a
typed value and a URL query inside a result, envelope building, `--json` stdout
purity and exit 4, MCP schemas and editing, HTTP status contracts with a real
loopback server on port 0, auth, allowlist and cancellation.

## Rollback

Each work package is independent from the next. Without `assert` or `extract`
nothing changes. A recording with results needs this release to be read back;
export or undo before downgrading.
