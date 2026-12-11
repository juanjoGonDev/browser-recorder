# Tasks: MCP clients understand workflow recordings

Delivery: task R on `feat/mcp-server` (PR #28) first; then one pull request
from `feat/mcp-recording-insight` onto `feat/mcp-server`. At most 95 changed
paths against it. Strict TDD per task: RED (failing for the right reason) →
GREEN → triangulate → REFACTOR. Commit per work package, Conventional
Commits, no AI attribution, `LEFTHOOK_EXCLUDE=test-coverage`. This branch
holds only this plan until PR #28 has merged the inputs stack; then
`git merge feat/mcp-server` (never rebase) before WP1.

## R. Reconciliation on `feat/mcp-server` (commit there: `fix: keep the MCP server working with workflow recordings`)

R1. [x] `git merge feat/editor-inputs-and-loops` into `feat/mcp-server`;
    resolve conflicts keeping both sides.
R2. [x] RED/GREEN: `describeRecording` over `flattenSteps` and `describeStep`
    (a version 3 recording with an `if` and a `repeat` is described in run
    order); typed values for the redactor from literal fills only.
R3. [x] RED/GREEN: a recording with a required input is a tool error before
    any browser starts; a not-found run maps to `replay-failed`.
R4. [x] Gates green on `feat/mcp-server`.

## WP1. Permissions (commit: `feat: add the MCP edit permission`)

1. [x] RED/GREEN: `edit` in `client-permissions.ts` (default off, parse,
   toggle, revoke); old files without it read as off.
2. [x] RED/GREEN: tools declare `permissions`; the gate needs all; the
   denial names the missing ones.
3. [x] RED/GREEN: TUI `e` with the y/n question on, none off; rows and hints
   within 80 columns.

## WP2. Workflow descriptions and inputs (commit: `feat: describe workflows and pass inputs over MCP`)

4. [x] RED/GREEN: `StepView` depth, parent, branch, detail; description
   `schemaVersion`, `inputs`, `inputSchema` (`input-schema.ts`).
5. [x] RED/GREEN: `replay_recording` `inputs` argument; resolver issues as a
   tool error with no browser; result `inputs` (masked), `steps`,
   `skippedSteps`, codes `none-found` and `exhausted`; `get_last_run` from
   `run.json`; activity counts inputs.

## WP3. Recording view and guide (commit: `feat: show full recordings and an editing guide to MCP clients`)

6. [x] RED/GREEN: `recording-view.ts`: tree with `index`, every masking rule,
   limits; the revision hash in composition.
7. [x] RED/GREEN: `step-schemas.ts` and `editing-guide.ts`, with the test
   that every step kind appears in both; `get_editing_guide`; instructions.

## WP4. Inspection (commit: `feat: inspect the page before a step over MCP`)

8. [x] RED/GREEN: `generateScript(..., { stopBefore })` and
   `inspect-prelude.ts` (snapshot with values stripped, candidates, groups,
   limits, fallback walker); `::inspect` parsing.
9. [x] RED/GREEN: `mcp-inspect.ts`: headless, no run folder, shared slot,
   cancellation, redaction, temp script cleanup, not-reached reasons;
   `inspect_page` handler and catalog entry.
10. [x] Headless integration (`tests/integration/composition/mcp-inspect.test.ts`)
    on the booking fixture: group locator for slots, a typed e-mail absent
    from the output, a skipped-branch stop.

## WP5. Proof, docs and archive

11. [x] E2E `tests/e2e/mcp-server.test.ts`: tools list, denied `get_recording`
    without `edit`, describe and replay the cookbook with inputs.
12. [x] README MCP section (tools, permissions, inputs, inspection);
    SECURITY.md (edit grant, what inspection reveals and redacts).
13. [x] Gates, self-review, release impact check (no bump inside 0.3.0).
14. [x] Merge the deltas into `openspec/specs/mcp-server` and
    `openspec/specs/tui`; archive the change.

## File forecast (≈ 58 of 95)

Source (26):

- `src/mcp-server/domain/`: `client-permissions.ts`, `tool-catalog.ts`,
  `tool-arguments.ts`, `activity-entry.ts` (M); `insight-tools.ts`,
  `recording-view.ts`, `input-schema.ts`, `step-schemas.ts`,
  `editing-guide.ts` (A)
- `src/mcp-server/application/`: `tool-calls.ts`, `tool-handlers.ts`,
  `mcp-session.ts`, `ports/recorder-tools.ts` (M); `insight-handlers.ts` (A)
- `src/script-generation/domain/`: `generate-script.ts` (M);
  `inspect-prelude.ts` (A)
- `src/replay/domain/parse-progress-line.ts` (M)
- `src/composition/`: `mcp-recorder-tools.ts`, `mcp-wiring.ts` (M);
  `mcp-inspect.ts` (A)
- `src/tui/`: `render/screens/mcp-screen.ts`, `domain/reduce-mcp.ts`,
  `domain/keymap.ts`, `domain/app-state.ts`, `application/mcp-flow.ts` (M)

Tests (23): 9 new unit files, 11 updated, the inspection integration test,
the e2e update, one support builder.

Docs (9): the archived change (proposal, design, tasks, two spec deltas), two
main specs, README.md, SECURITY.md.
