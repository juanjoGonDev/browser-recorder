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

1. [x] RED/GREEN: `recording-inputs.ts` types and limits; `InputReference` in
   `TextValue`, `NumberValue` and `DateValue`, and `input-is-true` in
   `Predicate` (`condition.ts`); `RecordingFormatError` carrying `field`;
   `FillValue` on fill and `string | TemplateSource` on goto
   (`recording-event.ts`); `inputs?` on `Recording`. Fix every exhaustive
   switch the compiler names (describe, redaction collection, renderers).
2. [x] RED/GREEN: `text-template.ts`: parse placeholders and `{{`/`}}`,
   placeholder and length limits, unknown format refused, URL origin rule;
   render with and without percent-encoding. Triangulate with a template that
   only escapes braces.
3. [x] RED/GREEN: `calendar-day.ts`: `yyyy-MM-dd` real-day check, `today`,
   `+N`/`-N` bounds, add days across months and leap years, format for every
   contract format, `en` and `es` month names.
4. [x] RED/GREEN: `parse-inputs.ts`: every declaration rule of the spec with
   a field-path message (`inputs[2].max`); duplicates; required xor default;
   sensitive rules; bounds order; absolute defaults inside bounds.
5. [x] RED/GREEN: `parse-value-sources.ts`: fill sources, URL templates,
   predicate references and `input-is-true`, each against the compatibility
   table; unknown and wrong-type references name the path.
6. [x] RED/GREEN: `parseRecording`: reads `inputs`, version 3 when inputs or a
   reference exist, version 2 byte-identical otherwise (round-trip test on a
   fixture without inputs).

## WP2. Resolution (commit: `feat: resolve replay inputs with defaults and bounds`)

7. [x] RED/GREEN: `resolve-inputs.ts` over the shared case table
   (`tests/support/input-cases.ts`): unknown name, missing required, wrong
   type, text coercion per type, defaults, relative defaults and bounds
   against an injected day, every issue reported at once.

## WP3. Script (commit: `feat: give generated scripts typed inputs`)

8. [x] RED/GREEN: `render-value.ts`: literal, input and template sources to
   `jsString`-safe runtime expressions; a hostile string stays a literal.
9. [x] RED/GREEN: `inputs-prelude.ts`: reads `BROWSER_RECORDER_INPUTS`, the
   16 KiB cap, resolution parity (the shared case table, run in a `vm`
   context), `::error -` and exit 2 before `openContext`, `rt.text`, `rt.url`
   with the origin re-check, native date fill.
10. [x] RED/GREEN: `generate-script.ts` header lists inputs and the hand-run
    line; the prelude is emitted only for a recording with inputs (a recording
    without inputs generates the same bytes as before); `render-input.ts` and
    `render-step.ts` use runtime values; the condition renderer evaluates input
    references and `input-is-true`.

## WP4. Replay plumbing (commit: `feat: hand resolved inputs to the replay`)

11. [x] RED/GREEN: `input-environment.ts`: always sets
    `BROWSER_RECORDER_INPUTS`, pins `BROWSER_RECORDER_TODAY` unless the parent
    sets it; `replay-runner.ts` merges it after the launch environment.
12. [x] RED/GREEN: run log `inputs` (strings masked) and string inputs in the
    redactor; `run-log-wiring.ts` passes them.
13. [x] RED/GREEN: `launch-replay.ts` resolves before launch; the TUI path
    (no supplied values) fails a required input with the CLI hint.

## WP5. CLI (commit: `feat: pass replay inputs from the command line`)

14. [x] RED/GREEN: tokenizer `--input` (multiple) and `--input-file`;
    `parse-input-pairs.ts`; `interpretArguments` refuses both on `mcp`.
15. [x] RED/GREEN: `read-input-file.ts` (path and `-`, 16 KiB, JSON object
    only) against the scratch directory and a piped stream.
16. [x] RED/GREEN: `replay-inputs.ts` and the services port: file then flags,
    sensitive `--input` refused, issues to stderr, exit 2, the inputs line.
17. [x] Usage text and its test.

## WP6. Views (commit: `feat: show bound values as their source`)

18. [x] RED/GREEN: `describe-step` for input and template sources; the
    editor's `e` on a bound value explains instead of editing.

## WP7. Proof, docs and archive

19. [x] Headless integration (`tests/integration/script-generation/inputs.test.ts`
    with `tests/fixtures/site/date-inputs.html`): text date in each format,
    native `date` and `month` inputs, template goto with encoding, an
    `input-is-true` branch, a hand run without a required input.
20. [x] E2E: `tests/e2e/cli-replay.test.ts` with `--input` and
    `--input-file -` on an isolated home.
21. [x] README "Inputs" section (declare, reference, CLI, hand run);
    SECURITY.md (environment boundary, URL origin rule, argv rule).
22. [x] Gates: `pnpm quality`, `pnpm test:coverage`, `pnpm build`; self-review;
    release impact check (`scripts/release-impact-policy.ts`): minor inside
    the unreleased 0.3.0, no bump.
23. [x] Merge the deltas into `openspec/specs/automation-workflows` and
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

## Apply notes

Commits: `c21055c` (WP1), `3121828` (WP2), `78f76db` (WP3), `92517f1` (WP4),
`791b81e` (WP5), `cc98f1e` and `479e574` (WP7 proof and docs), `286595e`
(WP6), `6962cb8` (run log fix found in self-review), merges of
`feat/recording-step-editor` up to `7e765db`.

Decisions and reconciliations:

- WP1 also carried the view changes (`describe-step`, the editor's `e` on a
  bound value): the new unions did not compile without them. WP6 then only
  stripped the literal query of a described URL template.
- Design D8 shows `goto https://clinic.example/slots?service={service}`, but
  also says "query stripped as today, placeholders kept". A literal query may
  hold a token, so the rule wins: a URL template is described as its text up
  to `?` or `#`, then `← ` and the inputs of the stripped part
  (`https://clinic.example/slots ← {service}`).
- The always-emitted prelude is unchanged; the inputs prelude and the
  `readInputs` line are emitted only for a recording that declares inputs, so
  every golden script keeps its bytes. A template without placeholders (only
  `{{`/`}}`) renders as its literal string.
- The `matches` operator refuses an input value at load
  (`checkReferences`): a pattern must be checked for safety when it is
  written, not when a run supplies it.
- The services port is fine-grained (`inputsOf`, `readInputFile`, `today`)
  and the resolution runs in the CLI application (`prepareInputs`), instead
  of the design's single composition `resolveInputs(slug, raw)` port: the use
  case stays testable with fakes and composition only does IO.
  `readInputFile` defaults to the process's stdin in
  `createReplayCommandServices`; tests inject it.
- The prelude parity test loads the prelude with `new Function` next to the
  condition prelude, not a `vm` context: same isolation from the module scope,
  less setup.
- `BROWSER_RECORDER_TODAY` is pinned only when the run resolved inputs (the
  recording declares some); `BROWSER_RECORDER_INPUTS` is always set (`{}`
  without inputs).
- The run log masks and redacts string inputs only; a date, a number and a
  flag are shown (self-review fix: the first cut masked dates too, against
  the spec). A string value with no declaration to tell its type is masked.
- MCP: `src/mcp-server` does not exist on this branch, so the rule "`mcp`
  refuses every replay option" was not implemented or tested here and was
  left out of the main CLI spec; the MCP change carries it.
- Merging the parent's condition form: a condition that uses an input
  (`input-is-true`, or an input as a compared value or day) is not editable
  in the TUI form; `e` reports it like a too-deep group ("change it in the
  file"). TUI forms for inputs are a later slice.
- Gates run: `typecheck`, `lint:strict`, `format:check`, `deadcode`,
  `deps:check`, `build`, every unit test, and the integration and e2e tests
  this change adds or touches (inputs, conditions, read-input-file,
  create-replay-command-services, run-log-wiring, cli-replay). The full
  real-browser suite and `test:coverage` were left to CI. Release impact:
  minor inside the unreleased 0.3.0, no bump.
- Review fixes: the inputs JSON cap is 16 KiB (was 64) and is checked on the
  resolved values in `resolveInputs`, because Windows caps the whole
  environment block at 32,767 characters; the error names the limit, never a
  value. A number supplied as text keeps the strict ASCII rule (`1.234` is
  1.234, `1,5` is refused), unlike condition values. `--input-file` reads past
  a UTF-8 byte order mark and is refused when given twice. Only string inputs
  can be sensitive, so a secret is a string input.
