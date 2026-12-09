# Tasks: typed recording inputs

Delivery: one pull request from `feat/recording-inputs` onto
`feat/recording-step-editor` (slice 1 of 3; see proposal). At most 95 changed
paths against it; check `git diff --name-only feat/recording-step-editor...HEAD
| wc -l` before every commit. Every behavior task is RED (failing test seen,
for the right reason) → GREEN → triangulate → REFACTOR. Commit per work
package, Conventional Commits, no AI attribution,
`LEFTHOOK_EXCLUDE=test-coverage`.

Prerequisite (done): PR #29's contract commit `9e8c6cf` (`condition.ts`, the
`if` member, `parse-condition.ts`, `parseRecording` for version 3) is merged
into this branch. Merge `feat/recording-step-editor` again before WP3 to get
the condition renderer and prelude.

## WP1. Contract (commit: `feat: declare typed inputs on recordings`)

1. [ ] RED/GREEN: `recording-inputs.ts` types and limits; `InputReference` in
   `TextValue`, `NumberValue` and `DateValue`, and `input-is-true` in
   `Predicate` (`condition.ts`); `RecordingFormatError` carrying `field`;
   `FillValue` on fill and `string | TemplateSource` on goto
   (`recording-event.ts`); `inputs?` on `Recording`. Fix every exhaustive
   switch the compiler names (describe, redaction collection, renderers).
2. [ ] RED/GREEN: `text-template.ts`: parse placeholders and `{{`/`}}`,
   placeholder and length limits, unknown format refused, URL origin rule;
   render with and without percent-encoding. Triangulate with a template that
   only escapes braces.
3. [ ] RED/GREEN: `calendar-day.ts`: `yyyy-MM-dd` real-day check, `today`,
   `+N`/`-N` bounds, add days across months and leap years, format for every
   contract format, `en` and `es` month names.
4. [ ] RED/GREEN: `parse-inputs.ts`: every declaration rule of the spec with
   a field-path message (`inputs[2].max`); duplicates; required xor default;
   sensitive rules; bounds order; absolute defaults inside bounds.
5. [ ] RED/GREEN: `parse-value-sources.ts`: fill sources, URL templates,
   predicate references and `input-is-true`, each against the compatibility
   table; unknown and wrong-type references name the path.
6. [ ] RED/GREEN: `parseRecording`: reads `inputs`, version 3 when inputs or a
   reference exist, version 2 byte-identical otherwise (round-trip test on a
   fixture without inputs).

## WP2. Resolution (commit: `feat: resolve replay inputs with defaults and bounds`)

7. [ ] RED/GREEN: `resolve-inputs.ts` over the shared case table
   (`tests/support/input-cases.ts`): unknown name, missing required, wrong
   type, text coercion per type, defaults, relative defaults and bounds
   against an injected day, every issue reported at once.

## WP3. Script (commit: `feat: give generated scripts typed inputs`)

8. [ ] RED/GREEN: `render-value.ts`: literal, input and template sources to
   `jsString`-safe runtime expressions; a hostile string stays a literal.
9. [ ] RED/GREEN: `inputs-prelude.ts`: reads `BROWSER_RECORDER_INPUTS`, the
   64 KiB cap, resolution parity (the shared case table, run in a `vm`
   context), `::error -` and exit 2 before `openContext`, `rt.text`, `rt.url`
   with the origin re-check, native date fill.
10. [ ] RED/GREEN: `generate-script.ts` header lists inputs and the hand-run
    line; the prelude is emitted only for a recording with inputs (a recording
    without inputs generates the same bytes as before); `render-input.ts` and
    `render-step.ts` use runtime values; the condition renderer evaluates input
    references and `input-is-true`.

## WP4. Replay plumbing (commit: `feat: hand resolved inputs to the replay`)

11. [ ] RED/GREEN: `input-environment.ts`: always sets
    `BROWSER_RECORDER_INPUTS`, pins `BROWSER_RECORDER_TODAY` unless the parent
    sets it; `replay-runner.ts` merges it after the launch environment.
12. [ ] RED/GREEN: run log `inputs` (strings masked) and string inputs in the
    redactor; `run-log-wiring.ts` passes them.
13. [ ] RED/GREEN: `launch-replay.ts` resolves before launch; the TUI path
    (no supplied values) fails a required input with the CLI hint.

## WP5. CLI (commit: `feat: pass replay inputs from the command line`)

14. [ ] RED/GREEN: tokenizer `--input` (multiple) and `--input-file`;
    `parse-input-pairs.ts`; `interpretArguments` refuses both on `mcp`.
15. [ ] RED/GREEN: `read-input-file.ts` (path and `-`, 64 KiB, JSON object
    only) against the scratch directory and a piped stream.
16. [ ] RED/GREEN: `replay-inputs.ts` and the services port: file then flags,
    sensitive `--input` refused, issues to stderr, exit 2, the inputs line.
17. [ ] Usage text and its test.

## WP6. Views (commit: `feat: show bound values as their source`)

18. [ ] RED/GREEN: `describe-step` for input and template sources; the
    editor's `e` on a bound value explains instead of editing.

## WP7. Proof, docs and archive

19. [ ] Headless integration (`tests/integration/script-generation/inputs.test.ts`
    with `tests/fixtures/site/date-inputs.html`): text date in each format,
    native `date` and `month` inputs, template goto with encoding, an
    `input-is-true` branch, a hand run without a required input.
20. [ ] E2E: `tests/e2e/cli-replay.test.ts` with `--input` and
    `--input-file -` on an isolated home.
21. [ ] README "Inputs" section (declare, reference, CLI, hand run);
    SECURITY.md (environment boundary, URL origin rule, argv rule).
22. [ ] Gates: `pnpm quality`, `pnpm test:coverage`, `pnpm build`; self-review;
    release impact check (`scripts/release-impact-policy.ts`): minor inside
    the unreleased 0.3.0, no bump.
23. [ ] Merge the deltas into `openspec/specs/automation-workflows` and
    `openspec/specs/cli`; archive as
    `openspec/changes/archive/<date>-recording-inputs/`.

## File forecast (≈ 73 of 95)

Source (35):

- `src/shared/domain/`: `recording.ts`, `recording-event.ts`, `condition.ts`,
  `describe-step.ts`, `step-kinds.ts` (M); `recording-inputs.ts`, `resolve-inputs.ts`,
  `text-template.ts`, `calendar-day.ts` (A)
- `src/script-library/domain/`: `parse-recording.ts`, `parse-condition.ts` (M);
  `parse-inputs.ts`, `parse-value-sources.ts` (A)
- `src/script-generation/domain/`: `generate-script.ts`, `render-input.ts`,
  `render-step.ts`, `js-literal.ts`, the condition renderer (M);
  `render-value.ts`, `inputs-prelude.ts` (A)
- `src/replay/`: `application/replay-runner.ts` (M);
  `domain/input-environment.ts` (A)
- `src/replay-run-log/domain/`: `run-log.ts`, `build-run-log.ts` (M)
- `src/cli/`: `adapters/tokenize-argv.ts`, `domain/interpret-arguments.ts`,
  `domain/usage-text.ts`, `application/run-replay-command.ts`,
  `application/ports/replay-command-services.ts` (M);
  `domain/parse-input-pairs.ts`, `application/replay-inputs.ts`,
  `adapters/read-input-file.ts` (A)
- `src/composition/`: `create-replay-command-services.ts`, `launch-replay.ts`,
  `run-log-wiring.ts`, `run-cli-app.ts` (M)
- `src/tui/domain/editor-edits.ts` (M)

Tests (29): 10 new unit files (one per new module above, the prelude parity
test included), 14 updated unit files, `tests/support/input-cases.ts`,
`tests/integration/script-generation/inputs.test.ts`,
`tests/fixtures/site/date-inputs.html`, `tests/integration/cli/` input file
test, `tests/e2e/cli-replay.test.ts`.

Docs (9): the archived change (proposal, design, tasks, two spec deltas), two
main specs, README.md, SECURITY.md.
