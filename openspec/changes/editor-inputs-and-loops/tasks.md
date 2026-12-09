# Tasks: edit inputs, bindings, pick-first and repeat in the TUI

Delivery: one pull request from `feat/editor-inputs-and-loops` onto
`feat/recording-pick-and-repeat` (slice 3 of 3). At most 95 changed paths.
Strict TDD per task: RED (failing for the right reason) → GREEN →
triangulate → REFACTOR. Commit per work package, Conventional Commits, no AI
attribution, `LEFTHOOK_EXCLUDE=test-coverage`. Merge the parent first so the
conditions editor (tree operations, condition form) is present.

## WP1. Draft and validation port (commit: `feat: let the editor draft inputs`)

1. [ ] RED/GREEN: `StepDraft.inputs`, `isDirty`, undo snapshots;
   `saveSteps` sends inputs; `LibraryService.saveSteps` writes them.
2. [ ] RED/GREEN: `AppServices.library.check` (composition over
   `parseRecording`) and the `editor-flow` apply intent that waits for it.
3. [ ] RED/GREEN: `canRepeat(kind)` in `step-kinds.ts`, used by the parser
   and the move guard; lift the slice 2 read-only guard.

## WP2. Run-inputs prompt (commit: `feat: ask for replay inputs in the TUI`)

4. [ ] RED/GREEN: `reduce-run-inputs.ts`: rows from declarations, prefill
   order (session value, default text), masking, cycling, Enter resolution
   with the first invalid field, session memory without sensitive values.
5. [ ] RED/GREEN: Library `p`/Enter routing, `replay-flow.ts` passes values,
   `AppServices.replay` gains `inputs`; keymap and `run-inputs-screen.ts`
   within 80 columns.

## WP3. Inputs panel and bindings (commit: `feat: edit inputs and bind values in the editor`)

6. [ ] RED/GREEN: `edit-inputs.ts`: add, replace, delete with the
   referenced-by guard (names the steps), rename guard.
7. [ ] RED/GREEN: `input-form.ts`: fields per type, inline syntax checks,
   build the declaration; apply through the check port.
8. [ ] RED/GREEN: `bind-form.ts`: literal, input (compatible inputs only,
   format, language) and template for fills; literal and template for gotos.
9. [ ] RED/GREEN: condition form accepts `{name}` values and offers
   `input is true` and `some`.

## WP4. Pick-first and repeat (commit: `feat: edit pick-first and repeat steps in the editor`)

10. [ ] RED/GREEN: `edit-workflow-steps.ts`: `f` convert, `l` wrap with the
    next-target default, unwrap, delete confirmation, moves into and out of
    bodies with `canRepeat`; offsets unchanged.
11. [ ] RED/GREEN: `pick-form.ts` (locator kind and text, check, action,
    window, if none) and the repeat header fields on the condition form.
12. [ ] RED/GREEN: `keymap-editor.ts` and `reduce-editor-forms.ts` (keeps
    `reduce-editor.ts` under 300 lines); rows and `editor-form-lines.ts`
    within 80 columns.

## WP5. Proof, docs and archive

13. [ ] TUI integration (`tests/integration/tui/`): build the cookbook
    recording from a plain one with keys only, save, reload, and replay
    through the prompt against the fixture site, headless.
14. [ ] Cookbook "In the TUI" section; README editor keys.
15. [ ] Gates, self-review, release impact check (no bump inside 0.3.0).
16. [ ] Merge the delta into `openspec/specs/tui`; archive the change.

## File forecast (≈ 62 of 95)

Source (30):

- `src/tui/domain/`: `app-state.ts`, `app-action.ts`, `intent.ts`,
  `keymap.ts`, `keymap-editor.ts`, `reduce-editor.ts`, `edit-steps.ts`, the
  conditions form and tree modules, `page-order.ts` (M);
  `reduce-run-inputs.ts`, `edit-inputs.ts`, `input-form.ts`, `bind-form.ts`,
  `pick-form.ts`, `edit-workflow-steps.ts`, `reduce-editor-forms.ts` (A)
- `src/tui/application/`: `replay-flow.ts`, `editor-flow.ts`,
  `editor-intents.ts`, `ports/app-services.ts` (M)
- `src/tui/render/screens/`: `editor-screen.ts`, `editor-rows.ts` (M);
  `run-inputs-screen.ts`, `editor-form-lines.ts` (A)
- `src/shared/domain/step-kinds.ts`, `src/script-library/application/library-service.ts`,
  `src/script-library/domain/parse-workflow-steps.ts`,
  `src/composition/create-app-services.ts` (M)

Tests (25): 9 new unit files, 15 updated, one TUI integration test.

Docs (7): the archived change (proposal, design, tasks, one spec delta), the
main tui spec, README.md, the cookbook page.
