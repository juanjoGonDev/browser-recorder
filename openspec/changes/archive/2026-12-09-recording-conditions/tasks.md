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

## 6. Review fixes

13. [x] ReDoS: patterns run in `node:vm` with a 100 ms limit; the guard also
    refuses repeated alternations and `{n}` (6058def).
14. [x] Tri-state checks: holds, fails or pending; `not` and unreadable values
    keep polling, unreadable at the end fails the run (7438267).
15. [x] CLI prints a taken branch before the skipped one (4f65e02).
16. [x] A branch starts where the other branch's earlier steps end (b4e45de).
17. [ ] Pending: opener, trigger and tab checks on the execution path only;
    refuse edits that separate a follow-up from its trigger.
18. [ ] Pending: one number parser shared by form and replay (NBSP, narrow
    NBSP, thin space, thousands groups, Unicode minus).
19. [ ] Pending: `isEnabled()` timeout bounded by the remaining window.
20. [ ] Pending: ISO date-time with a zone converted to the local date.
21. [ ] Pending: refuse a reversed `between` range with relative ends.
22. [ ] Pending: tests for the closed page, parseLocaleNumber, month names and
    an invalid `BROWSER_RECORDER_TODAY`; README, spec and design
    reconciliation for items 13-16.
