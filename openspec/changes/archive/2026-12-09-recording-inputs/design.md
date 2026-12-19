# Design: typed recording inputs

## Context

`recording-conditions` (PR #29, on `feat/recording-step-editor`) freezes the
step tree and the predicate contract: `src/shared/domain/condition.ts`, an
`if` member in `RecordingEvent`, value references that are discriminated
unions (`literal`, date `absolute` and `relative`), pre-order index identity,
schemaVersion 3 when the tree holds an `if`, `BROWSER_RECORDER_TODAY` for the
clock, and the date formats `iso`, `yyyy-MM-dd`, `dd/MM/yyyy`, `MM/dd/yyyy`
and `d MMMM yyyy` (Spanish or English month names). Its first follow-up is
`{ kind: 'input', name }`. This change adds that reference and the inputs it
points to. PR #23 asks for "typed JSON values ... with explicit variable/
parameter references rather than string templating of source code", input
schemas with "required/default values and bounds", "unknown input fields fail
validation", and inputs read "from a JSON file/stdin (avoid exposing secrets in
argv)".

Reconciled with the contract commit `9e8c6cf` on `feat/recording-step-editor`:
compared values are `TextValue` (`{ kind: 'literal', text }`), `NumberValue`
(`{ kind: 'literal', number }`) and `DateValue` (`absolute` or `relative`);
text predicates carry `operator`, `value` and `isCaseSensitive`; count and
number predicates carry `comparison` and `value`; date predicates carry
`formats` and a `range` (`before` … `after` with `date`, or `between` with
`from` and `to`). `flattenSteps` and `containsCondition` live in
`step-kinds.ts`; the parser is `parse-condition.ts`, and it reports
`Invalid recording: <field> must be <expected>.` with a field path such as
`events[3].condition.predicate.value`. Non-`if` events keep the loose check
they always had. The JSON below uses these names.

## Schema

```json
{
  "schemaVersion": 3,
  "name": "Book dentist",
  "inputs": [
    {
      "name": "from",
      "type": "date",
      "description": "First day to look for a slot",
      "isRequired": false,
      "default": { "kind": "relative", "days": 1 },
      "min": { "kind": "relative", "days": 0 }
    },
    { "name": "service", "type": "string", "isRequired": false, "default": "Check-up", "options": ["Check-up", "Cleaning"] },
    { "name": "people", "type": "number", "isRequired": false, "default": 1, "min": 1, "max": 8, "isInteger": true },
    { "name": "book", "type": "boolean", "isRequired": false, "default": false },
    { "name": "pin", "type": "string", "isRequired": true, "isSensitive": true }
  ],
  "events": [
    { "kind": "goto", "offsetMs": 0, "pageId": "page1",
      "url": { "kind": "template", "text": "https://clinic.example/slots?service={service}" } },
    { "kind": "fill", "offsetMs": 2100, "pageId": "page1", "target": { "...": "Target" },
      "value": { "kind": "input", "name": "from", "format": "dd/MM/yyyy" }, "isSensitive": false },
    { "kind": "fill", "offsetMs": 3400, "pageId": "page1", "target": { "...": "Target" },
      "value": { "kind": "template", "text": "{people} people from {from|d MMMM yyyy}" }, "isSensitive": false },
    { "kind": "if", "offsetMs": 5000, "pageId": "page1",
      "condition": { "predicate": { "kind": "input-is-true", "name": "book" }, "windowMs": 0 },
      "then": [ { "kind": "click", "...": "Confirm" } ], "else": [] }
  ]
}
```

Types, in `src/shared/domain/recording-inputs.ts`:

```ts
export type InputType = 'string' | 'number' | 'boolean' | 'date';
interface InputBase<T extends InputType> {
  readonly name: string;
  readonly type: T;
  readonly description?: string;
  readonly isRequired: boolean;
}
export type InputDeclaration =
  | (InputBase<'string'> & { default?: string; minLength?: number; maxLength?: number;
      options?: readonly string[]; isSensitive?: boolean })
  | (InputBase<'number'> & { default?: number; min?: number; max?: number; isInteger?: boolean })
  | (InputBase<'boolean'> & { default?: boolean })
  | (InputBase<'date'> & { default?: DateValue; min?: DateValue; max?: DateValue });
/** Dates are absolute `yyyy-MM-dd` days once resolved. */
export type InputValue = string | number | boolean;
export type InputValues = Readonly<Record<string, InputValue>>;
export type FillValue = string | InputSource | TemplateSource;
export interface InputSource { kind: 'input'; name: string; format?: DateFormat; language?: 'en' | 'es' }
export interface TemplateSource { kind: 'template'; text: string }
```

`DateValue` and `DateFormat` are the conditions contract's types; `TextValue`,
`NumberValue` and `DateValue` in `condition.ts` each gain `InputReference =
{ kind: 'input'; name }`, and `Predicate` gains `{ kind: 'input-is-true'; name
}`. `fill.value`
becomes `FillValue` and `goto.url` becomes `string | TemplateSource`: a union
on the existing field, not a second field, so the compiler finds every
consumer and no dead `value` can hold a stale secret.

Named limits: `MAX_INPUTS` 20, `INPUT_NAME_PATTERN`, `MAX_DESCRIPTION_LENGTH`
200, `MAX_STRING_INPUT_LENGTH` 2000, `MAX_OPTIONS` 50, `MAX_TEMPLATE_LENGTH`
2000, `MAX_PLACEHOLDERS` 10, `MAX_INPUTS_JSON_BYTES` 16384, and the contract's
`MAX_RELATIVE_DAYS` 3660.

## Decisions

### D1. Required xor default

Every input is either required or has a default. An optional input without a
default would make every reference nullable, and a step cannot type "nothing"
in a meaningful way. Sensitive inputs must be required, so no secret default
sits in `recording.json` and the MCP slices never need to mask a default.

### D2. References are data, two shapes

`{ kind: 'input' }` is the structured case (the TUI's "bind" creates it, the
type checker reads it directly); `{ kind: 'template' }` covers mixed text and
URLs. A literal string never interpolates, so recorded text containing `{`
replays unchanged. Templates render values, never code: the generator emits
`rt.text(...)`/`rt.url(...)` calls whose arguments go through `jsString`.

Compatibility table (checked by the parser):

| Slot | string | number | boolean | date |
| --- | --- | --- | --- | --- |
| fill `input` | yes | yes | no | yes (format) |
| template placeholder | yes | yes | no | yes (format) |
| URL template placeholder | not sensitive | yes | no | yes |
| `TextValue` | yes | no | no | no |
| `NumberValue` (count, number) | no | yes | no | no |
| `DateValue` (range dates) | no | no | no | yes |
| `input-is-true` | no | no | yes | no |

### D3. URL templates keep their origin

The text before the first placeholder must parse, with a dummy path, as an
http or https URL whose origin is complete (`https://host[:port]/`). Values are
`encodeURIComponent`-ed. The runtime checks the rendered URL's origin against
the template's before `goto`. Rationale: a value supplied by a CLI user, a
cron job or, later, an AI client must not move a recording to another site.

### D4. One resolution rule, two implementations

`resolveInputs(declarations, supplied, today)` in
`src/shared/domain/resolve-inputs.ts` returns `{ kind: 'resolved', values }` or
`{ kind: 'invalid', issues: [{ name, message }] }`. It reports every problem,
not the first. Text coercion: numbers `^-?\d+(\.\d+)?$`, booleans `true` and
`false`, dates `yyyy-MM-dd`, `today`, `+N`, `-N` (the condition form's
grammar). JSON values of the right type pass as they are. The generated
prelude carries the same rules in plain JavaScript for hand runs. A shared
case table (`tests/support/input-cases.ts`) runs through both, so drift fails
a test.

### D5. The environment carries inputs; the app pins the day

The app resolves first (so a bad value exits 2 with a precise message and no
browser), then sets `BROWSER_RECORDER_INPUTS` to the resolved JSON and, unless
already set, `BROWSER_RECORDER_TODAY` to the day it resolved against. The
variable is always set (to `{}` without inputs), like the run folder variable,
so a shell value never leaks into an app run. Pinning the day makes relative
dates in conditions and inputs agree for the whole run, even across midnight.
This narrows the conditions contract's "replay machine's local date" to "the
day the run started"; tests already inject the day, so nothing observable to
them changes.

Why not stdin: stdin carries the certificate handoff line and the abort line,
and a hand run has no handoff. Why not argv: every local user can read it.
The environment is readable by the same user only, the same boundary as the
plaintext `recording.json`. SECURITY.md says so; a stdin handoff for sensitive
inputs is a follow-up.

The prelude reads the variable once, parses at most 16 KiB, resolves, and on
a problem prints `::error - "<message>"` and exits 2 before `openContext`.

### D6. Date-formatted fill

`rt.fill(locator, rt.text(source), options)`: the value expression is computed
at run time, before the input plan runs, so human typing still types it key by
key. A fill whose value is exactly one date input first asks the element its
`type`; for `date`, `month`, `week` and `datetime-local` it calls
`locator.fill()` with the native form (`yyyy-MM-dd`, `yyyy-MM`, `yyyy-Www`,
`yyyy-MM-ddT00:00`) and skips typing, because keyboard entry into native date
inputs depends on the browser's locale. `time` and other non-day inputs fail
the step with a message naming the type. Formatting follows the contract's
format names; `d MMMM yyyy` writes `15 January 2027` (`en`) or
`15 de enero de 2027` (`es`), both of which the contract's parser reads back.

### D7. CLI

`tokenize-argv` gains `input: { type: 'string', multiple: true }` and
`input-file: { type: 'string' }`. `parse-input-pairs.ts` (pure) splits at the
first `=`. The command carries raw pairs and an optional file path; the
`ReplayCommandServices` port gains `resolveInputs(slug, raw)`, implemented in
composition with the shared resolver and a bounded file/stdin reader
(`src/cli/adapters/read-input-file.ts`). The resolver knows which inputs are
sensitive, so composition refuses a sensitive `--input`. Exit code 2 covers
every input problem, like any usage error. `run-replay-command.ts` is near the
300-line cap, so the input step goes to `replay-inputs.ts` beside it.

### D8. Library, editor and views

- `parseRecording` reads `inputs` and every reference (`parse-inputs.ts`,
  `parse-value-sources.ts`) and picks version 3 when `containsCondition` is
  true, inputs exist, or a reference exists (`needsVersion3`). The contract's
  `fail(field, expected)` throws a `RecordingFormatError` that keeps the same
  message and also carries `field` (`events[4].value.name`), so the later MCP
  `validate_recording` returns paths without parsing messages.
- The editor keeps working unchanged: `saveSteps` spreads the opened recording,
  so inputs survive a TUI edit. `e` on a bound fill or a template goto says
  the value comes from an input instead of opening a text field.
- `describe-step` renders sources: `fill "Date" ← {from|dd/MM/yyyy}`,
  `goto https://clinic.example/slots?service={service}` (query stripped as
  today, placeholders kept).
- The redactor's value list gains every supplied string input of at least 3
  characters; the run log gains `inputs` with string values as `"•••"`.

### D9. Until the TUI prompt (slice 3)

`launchReplay` resolves with no supplied values when the TUI starts a replay.
A recording whose inputs all have defaults runs; one with a required input
fails before launch with `Input "pin" is required. Run it with
browser-recorder replay <slug> --input-file -.` The TUI already shows launch
failures. The spec states the durable rule (no value, no launch, the message
names the input), so slice 3's prompt changes no requirement here.

## Architecture

| Layer | Module | Change |
| --- | --- | --- |
| shared/domain | `recording-inputs.ts` | declarations, values, sources, limits, compatibility |
| shared/domain | `resolve-inputs.ts` | coercion, defaults, bounds, issues |
| shared/domain | `text-template.ts` | parse, placeholders, render, URL origin rule |
| shared/domain | `calendar-day.ts` | day grammar, relative days, formatting by format and language |
| shared/domain | `condition.ts`, `recording-event.ts`, `recording.ts` | input references, `input-is-true`, `FillValue`, URL template, `inputs` |
| script-library/domain | `parse-inputs.ts`, `parse-value-sources.ts`, `parse-recording.ts` | validation with paths, version rule |
| script-generation/domain | `render-value.ts`, `inputs-prelude.ts`, `generate-script.ts`, `render-input.ts`, `render-step.ts` | runtime values, prelude, header |
| replay | `input-environment.ts`, `replay-runner.ts` | the two variables |
| replay-run-log/domain | `run-log.ts`, `build-run-log.ts` | `inputs`, redaction |
| cli | `parse-input-pairs.ts`, `replay-inputs.ts`, `read-input-file.ts`, tokenizer, usage | flags and resolution |
| composition | `create-replay-command-services.ts`, `launch-replay.ts`, `run-log-wiring.ts` | wiring |

No feature imports another: the resolver lives in the shared kernel because the
CLI, the TUI (slice 3) and composition all need it and it is pure.

## Security

- No input value is ever source code; templates render through `jsString`.
- Origins of URL templates are literal and re-checked at run time; sensitive
  inputs never enter URLs, the CLI's argv, the run log or a view.
- The inputs file is bounded to 16 KiB and parsed with `JSON.parse` only.
- Input names are restricted to a pattern, so they are safe in the script
  header and in terminal output; descriptions are sanitized when shown and are
  never printed into the script.

## Timing and progress

Inputs change no timing and no marker. Resolution happens before the clock
starts. A native date fill takes one `fill` call in both timing modes.

## File forecast

About 73 changed paths against `feat/recording-step-editor` (limit 95): 35
source, 29 test and fixture files, 9 OpenSpec and docs paths after archiving.
The list is in tasks.md.

## PR #23 tasks advanced (none completed in full)

- "- [ ] Implement typed input, variable, extract, set, assert, return and
  screenshot steps; preserve standalone generated ESM." (typed input only)
- "- [ ] Add CLI --json and typed input via file/stdin; keep human output and
  exit codes backward compatible." (typed input via file/stdin; no `--json`)
- "- [ ] Add headless fixture tests for stock true, stock false, unknown,
  missing data, bad input, cancellation and malformed output." (bad input)

## Follow-ups

- Sensitive inputs over a stdin handoff line instead of the environment.
- Outputs, variables, extraction and `return` (PR #23 tasks 1.2 and 1.3).
- String patterns with the contract's bounded regular-expression rules.
- Date-time inputs and time zones other than the replay machine's.
- Remembering inputs between TUI sessions (slice 3 keeps them per session).
