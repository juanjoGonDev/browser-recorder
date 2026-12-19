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
