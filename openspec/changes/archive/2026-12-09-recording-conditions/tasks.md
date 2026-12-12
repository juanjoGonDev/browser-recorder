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
17. [x] Opener, trigger, URL-wait and tab checks look only at the steps on the
    same execution path (`stepsOnPath`); the editor refuses a move, a wrap or
    `o` that leaves a follow-up after a different step (2756b3a).
18. [x] One number parser (`parseLocaleNumber`, `parseWholeNumber`) shared by the
    form and the replay; the prelude and the domain agree on one table; the
    five golden scripts were regenerated and reviewed (a557674).
19. [x] Page reads, `isEnabled()` included, are bounded by the remaining window
    (c7e756a); every read keeps a 250 ms floor, because 1 ms made a real
    `innerText` time out in the headless integration run (65095e1).
20. [x] An ISO date-time with a zone converts to the local day (617d703).
21. [x] A reversed `between` range is refused, relative ends included, in the
    form and when a file is loaded (1165139).
22. [x] Tests for the closed page, the decision and skip printing, month names,
    `parseLocaleNumber` and an invalid `BROWSER_RECORDER_TODAY` (65095e1); README, the
    spec and this design reconciled for items 13-21 (the docs of items 17-21
    were written together here, in the last commit of the group).
23. [x] Behavior tests for the condition form edits in `editor-edits.ts`, which
    the per-file coverage threshold asked for (e338e76).

Reconciliation notes: the design named `{n}` repeats and alternations in the
ReDoS guard only as "a quantified group"; the code (and now the design and
spec) refuses any repeated group that repeats something or chooses between
alternatives. A reversed range that mixes an absolute and a relative end is
still accepted at load and in the form: it cannot be compared before the day of
the replay.

## 7. CodeRabbit round

Docs reconciled with the fixes of the review round (README, the design, the
spec and `openspec/specs/`):

- Loading refuses a `pageId` that is not `page<number>` (it becomes a variable
  name in the script) and a step that uses a tab only one branch opens, as the
  editor does.
- A URL condition is redacted in the run log before the URL is shortened.
- Follow-up triggers (popup, dialog, file chooser, URL wait) are checked per
  occurrence and along their own path: a URL wait follows its own tab, a popup
  its opener's tab; a move that would let a different step become the trigger is
  refused.
- A whole-number threshold is written without an exponent and keeps its value
  on reopen.
- ISO dates: an impossible calendar date or an invalid clock field is refused
  before conversion; years below 100 are kept.
- The condition read timeout is computed after the presence check; the 250 ms
  floor per read stays.
- Saving keeps the on-disk fields the loader does not read; a partial save
  exposes the committed steps to the editor, which keeps the draft unsaved.
- The undo hint is hidden when there is no history.

## 8. Stack integration follow-up

24. [x] Align the generated-condition assertion with the inherited safe-literal
    serializer: expect escaped comparison operators and verify the script still
    parses. Keep the production serializer unchanged.
25. [ ] Keep finite numeric condition values as data: render safe string
    literals converted with `Number`, update the generated-script regression
    test, and verify CodeQL closes the code-construction alerts.
