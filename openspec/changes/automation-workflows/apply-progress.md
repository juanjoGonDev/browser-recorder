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

## Group 3: parent protocol and run log (done)

- `::result` is decoded by `replay/domain/result-marker.ts`; a refused line
  adds a warning without its text. `build-results.ts` keeps the first report
  of each declared name with the declared kind, type and shape, redacts it and
  holds the set to 16 KiB.
- Run log version 2: `results` only for recordings that declare them, and
  `isPartial` when the run did not succeed. Version 1 is still read.
- `shared/domain/result-envelope.ts` builds the envelope from the redacted
  log data.
- Secrets for string results are the literal text of sensitive fills and the
  values of inputs declared sensitive; `error.message` goes through the full
  run log redactor.

Reconciliation:

- No `ResultRedactor` port was added: values are redacted once, when the run
  log is built, and every consumer reads that output. design.md says so now.
- Correction: the envelope uses `stepIndex` and `{ code, stepIndex, message }`,
  as design.md first said; only the persisted record uses `step`.

## Group 4: CLI (done)

- `--json` moves all human output to stderr and writes one envelope on stdout
  for every outcome after argument parsing, including a recording that was not
  found or refused inputs (empty `runId`, no results, status `failed`).
  Usage errors from argument parsing print no envelope.
- Exit 4 when a successful run holds a `false` assertion; other codes win.
- The `results` block follows the summary; on a failure it shows what settled.
- The envelope's facts come from the run log builder, so they are redacted.
- The end-to-end cancel test is skipped on Windows, which cannot deliver
  SIGINT to a child; a unit test covers the cancelled envelope there.
- `openspec/specs/cli` is updated when the change is archived.

## Review fixes (done)

- Number and currency reading moved to `number-prelude.ts` and made strict: one
  number per text, signs kept, ambiguous text refused.
- Every evaluation failure settles the result with a code; the password check
  has a timeout; only the first message line decides `page-closed`.
- A cancel prints settled results first (`withResults` wraps `rt.onAbort`).
- `multiple` is refused for `count` and `exists`; URL attributes lose query and
  fragment; the `value` attribute of a sensitive field is refused; inputs
  referenced by sensitive fills are secrets; `--json` writes its envelope even
  when the command throws.
- Known limit: a field is treated as sensitive when its rendered target equals
  that of a sensitive fill.

## Group 5: MCP (done)

- `replay_recording` and `get_last_run` add `resultsVersion` and `results`;
  `output` is the envelope map when there are results, else unchanged.
- The result marker reader moved to `shared/domain/read-result-record.ts` so a
  saved `run.json` is read with the same checks.
- `describe_recording` lists `results`; the run log and MCP describe an assert
  by name and predicate kind, the TUI still shows the compared literal.
- `get_recording` (Edit permission) keeps assert literals: a client needs them
  to edit the step.
- The editing and password-redaction tests cover behaviour that groups 1 to 4
  already had, so they never failed first.

## Group 6: TUI authoring (done)

- `r` adds an assert or extract after the selected step, `e` edits one and `v`
  previews it. The form is `tui/domain/result-form.ts`; the loader validates it.
- The type follows from the transforms, so the form has no type row. Transforms
  are up to four choice rows (none removes one; changing rows reorders).
- A typed assert checks an element state. An assert with another predicate keeps
  it; only name, window and on-false are edited.
- Number formats are presets; a date takes one format per edit.
- The editor lists the declared results above the step tree.
- Preview runs the recording headless in a throwaway session up to the
  top-level step holding the result (`composition/preview-result.ts`). Required
  inputs without a default cannot be asked there, so such a preview fails.
- TDD: the form and preview tests were written with the code and not watched
  failing first, except the empty-draft case.

## Group 7: local automation server (done, synchronous only)

- `src/automation-server/` (domain, application, adapters), wired only in
  `composition/{published-runs,automation-server-wiring,serve-production-automation}.ts`.
  Runs go through the MCP `RecorderTools`, so there is one runner.
- The dependency-cruiser rules are generic per feature, so the new feature is
  already covered and `.dependency-cruiser.json` is unchanged.
- The token also comes from `BROWSER_RECORDER_SERVER_TOKEN_FILE`, needs 16
  characters and is removed from the environment before any replay.
- `--publish` is required; the optional app-data config file is not built.
- The rate limit counts authorised requests only, so a local process without
  the token cannot lock the owner out.
- Not built: an origin allowlist for redirects. URL inputs cannot change the
  origin (templates keep it literal).
- Docs: `docs/local-server.md`. README and SECURITY are left for group 9.
- TDD: the tests failed first only because the modules did not exist, except
  the CLI parsing and the rate limit order, which failed on behaviour.


## Second review fixes and group 9 (done)

- Result form: all eight decimal/group pairs; fields left as shown keep the stored target and transforms; later transform slots stay visible.
- Server: caller and token checked before the body; unfinished bodies are dropped on close; unknown `--publish` fails at startup; port 80 Host; `blocked`, `none-found` and `exhausted` reach the HTTP envelope.
- Preview: cancelled by Esc and on quit; the editor warns that earlier steps run again.
- Redaction tests for `get_recording` and errors over MCP; they passed at once and were checked by breaking the redaction.
- Real headless `serve` and preview tests. The `serve` success path passed at once.
- Redirects are not restricted. Picking a target from other steps and a `TokenSource` port are not built.
- Comments added by the branch removed; version 0.5.0.
- Checks: typecheck, lint:strict, format:check, deadcode, deps:check pass; test:coverage 596 files and 7349 tests passed (35 skipped), lines 98.63%; build passes.
- Left: asynchronous mode, group 8, CLI `--json` still reports `replay-failed` for blocked or nothing found.
