# Apply progress

## Group 1: result contract (done)

- `src/shared/domain/result-step.ts` holds the result types, limits and the
  closed sets (types, sources, transforms, marks). `ResultName` reuses
  `INPUT_NAME_PATTERN`; `inputs-prelude.ts` now builds its pattern from the
  shared value, so no copy remains and generated scripts are byte-identical.
- `assert` and `extract` are `RecordingEvent` kinds, follow-ups (no human
  pause), allowed in a repeat body, described by `describe-step`.
- Loader: `parse-result-steps.ts`; schema version 4 only when a result step
  exists; names unique across the tree; at most 20 result steps; the last
  typed transform must produce `type` (count gives number, exists boolean).
- Strict check, MCP schemas (`2 | 3 | 4`), editing guide examples and the
  recording summary (`results`) updated.

Reconciliations:

- Transform locale fields are flat (`{ kind: 'money', decimal, group }`), as in
  the JSON examples and the spec scenarios, not nested under `locale`.
- `group` is a capture-group index for `match` and a group mark for
  `number`/`money`.
- The envelope example's kind `extraction` is a typo: the kind is `extract`.

## Group 2: evaluation in the script (done)

- `result-prelude.ts` (waits, sources, transforms, limits, sensitive guard,
  markers) and `render-result-steps.ts`. Only a recording with result steps
  carries them; others generate the same bytes.
- Results are settled in memory and printed once per name at the end of the
  run (the last repeat iteration wins); a result that never ran is printed as
  `skipped` only when the run succeeded or stopped on a false assertion.
- `assert` reuses `rt.decide`; `onFalse: stop` throws a private signal that
  `rt.finish` turns into a successful end.
- Number text must match the declared locale exactly, group marks included.

Reconciliations:

- A comparison over a result is the predicate
  `{ kind: 'result', name, comparison, value }`, not `subject: { result }` on a
  `number` predicate, which has no place for it. It reads an earlier,
  non-list `number` or `money` extract; text subjects are not supported.
- A `date` extract yields `YYYY-MM-DD` only: no accepted format carries a time.
- A null attribute counts as an absent element (`missing` or `not-found`).
