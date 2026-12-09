# Tasks: recording conditions

Delivery: commits on `feat/recording-step-editor`, stacked on
`feat/recording-restart-pause` (the MCP pull requests come after it); at most
95 changed paths against it. Every behavior task
is RED (failing test seen) → GREEN → triangulate → REFACTOR.

## 1. Contract

1. [x] RED/GREEN: `condition.ts` types and limits; `if` in `RecordingEvent`;
   schemaVersion 2 | 3; `flattenSteps` and `containsCondition`.
2. [x] RED/GREEN: `parseRecording` reads 1, 2 and 3, validates the tree and
   every predicate, picks the version from the content.

## 2. Script and runtime

3. [x] RED/GREEN: predicate rendering and the if/else block with skip ranges,
   `let` tabs, sibling neighbours and `rt.reach`.
4. [x] RED/GREEN: condition prelude: probe, number and date parsing, decide,
   skip filter on dialog and file queues, schedule clock.
5. [x] Headless integration: true branch, false branch, nested, closed page and
   ambiguous target, timing of a skipped branch, cookie banner end to end.
   (A closed page is covered by the prelude's own check; the integration test
   exercises the ambiguous target and an invalid locator as technical errors.)

## 3. Progress and consumers

6. [x] RED/GREEN: `::skip` marker, `skipped` status, TUI replay rows, CLI
   printer, run log status, flattened indexes for offsets, CLI, run log and
   redaction.
7. [~] RED/GREEN: describe-step and describe-event for `if`; timeline rows.
   (Describing an `if` is done everywhere; the timeline still lists only
   top-level steps, a follow-up kept out for the path budget.)

## 4. Editor

8. [x] RED/GREEN: tree operations (wrap, unwrap, other branch, cross-branch
   move, delete with confirmation) and tree-aware pause, delete and move.
9. [x] RED/GREEN: tree-aware tab-order guard and navigation column.
10. [x] RED/GREEN: condition form domain and keys; rendering of the tree and
    the form within 80 columns.

## 5. Docs and archive

11. [x] README "Conditions" with its security notes (kept out of `SECURITY.md`
    for the path budget), gates, self-review.
12. [x] Merge the delta into `openspec/specs/` and archive this change.
