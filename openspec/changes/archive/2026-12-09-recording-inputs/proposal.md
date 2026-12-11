# Proposal: typed recording inputs

## Intent

The owner wants to say "book the first appointment from this date onward" and
have a recording do it, run after run, with a different date each time, from
the CLI, the TUI and later an AI client. Today every value a recording uses is
frozen at capture: the typed text, the visited URL and, since the conditions
change, the reference date of a date predicate. Add typed input parameters that
a recording declares and that its steps reference, supplied at replay time.

This is the "typed input" part of the `automation-workflows` proposal (PR #23,
design "Inputs, predicates, variables and outputs"; tasks 1.2 and 1.4) and the
`{ kind: 'input', name }` reference that the conditions change
(`recording-conditions`, PR #29) left as its first follow-up.

## Delivery and slicing

The owner's plan named one pull request for "parameters, date pickers and
loops". Its file forecast is about 120 changed paths, over the 95-path limit,
so it is re-sliced into three stacked pull requests, each useful on its own:

| Order | Change | Branch | Scope |
| --- | --- | --- | --- |
| 1 | `recording-inputs` (this) | `feat/recording-inputs` | input model, references, date-formatted fill, script and CLI supply |
| 2 | `recording-pick-and-repeat` | `feat/recording-pick-and-repeat` | pick-first-matching, bounded repeat-until, progress, cookbook |
| 3 | `editor-inputs-and-loops` | `feat/editor-inputs-and-loops` | TUI: run-inputs prompt, inputs panel, bindings, pick-first and repeat forms |

The MCP server (PR #28) now sits above all three and merges the third; MCP
support for inputs comes in `mcp-recording-insight`. This change touches no
MCP code.

## Scope

In:

- Input declarations on a recording: name, type (`string`, `number`,
  `boolean`, `date`), description, required or default, bounds (length and
  options for strings, min, max and integer for numbers, min and max for
  dates), and a sensitive flag for strings.
- References to inputs from:
  - fill text: a whole input (dates with an explicit format) or a template;
  - goto URLs: a template whose origin stays literal;
  - predicate values: text, number and date references gain
    `{ kind: 'input', name }`;
  - a new `input-is-true` predicate on a boolean input.
- Validation when loading and saving: every reference names a declared input
  of a compatible type, bounds are consistent, limits are named.
- Resolution: one pure rule set for defaults, required inputs, type coercion
  and bounds, used by the CLI before it spawns anything.
- Supplying inputs:
  - CLI `--input name=value` (repeatable) and `--input-file <path|->` for a
    JSON object from a file or stdin; sensitive inputs only through the file;
  - generated `script.mjs`: `BROWSER_RECORDER_INPUTS` (JSON) for a hand run,
    with the same defaults and errors; the app always sets it.
- Date-formatted fill into native date inputs and text inputs.
- Run log: the inputs a run used, with string values masked; string inputs are
  redacted from every logged text.
- Views: the timeline, editor rows and CLI step list show a bound value as its
  source (`{from|dd/MM/yyyy}`), never a resolved secret.

Out (later slices or follow-ups):

- Pick-first, repeat-until and the not-found outcome (slice 2).
- Every TUI form: run-inputs prompt, inputs panel, binding (slice 3). Until
  slice 3 the TUI replays a recording whose inputs all have defaults and
  explains how to run one with required inputs from the CLI.
- MCP `replay_recording` inputs and `describe_recording` declarations
  (`mcp-recording-insight`, after PR #28).
- Outputs, variables, extraction and return (PR #23 tasks 1.2 and 1.3).
- Secret inputs handed over stdin instead of the environment.

## Risks

- Inputs reach the child through the environment, which processes of the same
  user can read. That is the same trust boundary as `recording.json`, which
  already stores typed passwords in plaintext; argv, which every user can read,
  is never used. A stdin handoff for sensitive inputs is a follow-up.
- The resolution rules exist twice: TypeScript for the app and JavaScript in
  the generated prelude for hand runs. One shared table of cases runs against
  both so they cannot drift.
- A URL template could move a run to another site: the origin must be literal
  and is checked again at run time, and sensitive inputs are refused in URLs.

## Success criteria

- `browser-recorder replay book-dentist --input from=2027-01-15` types the
  formatted date, compares slot dates against it, and the run log records it.
- `BROWSER_RECORDER_INPUTS='{"from":"+3"}' node script.mjs` runs the same way;
  a missing required input exits 2 with a message naming it.
- A recording without inputs stays schemaVersion 2 and byte-identical.
- Release impact: runtime change, minor. The stack ships inside the unreleased
  0.3.0, so no bump unless 0.3.0 is released first.
