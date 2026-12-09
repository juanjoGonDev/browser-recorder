# Tasks: recording editor

Delivery: single pull request on `feat/recording-editor`, stacked on
`feat/recording-restart-pause`; at most 95 changed paths. Every behavior task
is RED (failing test seen) → GREEN → triangulate → REFACTOR.

## 1. Shared step kinds

1. [x] RED: `tests/unit/shared/step-kinds.test.ts` pins `isFollowUp`,
   `isPassive` and the new `armsNavigation` (click arms; hover, scroll,
   wait-for-url, dialog and page-opened do not).
2. [x] GREEN: move `step-kinds.ts` to `src/shared/domain/`, add
   `armsNavigation`, use it in `generate-script`; golden script tests stay green.

## 2. Library service saveSteps

3. [x] RED: `tests/unit/script-library/library-service-save-steps.test.ts`:
   saved steps reload with the other fields kept and the script regenerated;
   changed on disk refused with nothing written; invalid event refused with
   nothing written; a second save from the returned recording succeeds.
4. [x] GREEN: `LibraryService.saveSteps`; `writeFiles` returns the stamped
   recording.

## 3. Draft domain

5. [x] RED/GREEN: `editor-input` (pause parsing with `.` and `,`, bounds,
   seconds formatting, http/https URL check).
6. [x] RED/GREEN: `edit-steps` (pause before, delete, swap up/down, set pause,
   set fill text, set URL) with the timing rules of design.md, including the
   first step, the last step and a legacy decreasing pair.
7. [x] RED/GREEN: `page-order` (before open, never opened, after close, tab 1
   needs no opening step).
8. [x] RED/GREEN: `step-navigation` (loads, reloads, history, tabs, navigates
   and `after #N`, passive steps ignored, per-tab triggers, no trigger).

## 4. Editor state machine and keys

9. [x] RED/GREEN: `editor-state` + `reduce-editor` via `appReducer`: open,
   select, delete, move session as one undo, edits (text, masked text, URL,
   pause, invalid input, unchanged value), undo limit, tab-order refusal,
   discard question, saved, failure, notice, dirty after undoing everything.
10. [x] RED/GREEN: `keymap-editor` for every mode and the Library `e` key.

## 5. Flow, wiring and port

11. [x] RED/GREEN: controller tests: `e` opens the selected recording; `s`
    saves through `saveSteps` with the opened recording; failure shown inline;
    nothing to save; Esc with and without changes; `y`/`n` on the question;
    Enter applies an edit; an unreadable entry does not open.
12. [x] GREEN: `AppServices.library.saveSteps`, composition wiring with an
    integration test through `createAppServices`, and the fake services.

## 6. Rendering

13. [x] RED/GREEN: `editor-rows` columns, narrow plans, masked summary, warning
    `no trigger`.
14. [x] RED/GREEN: `editor-screen` per mode (detail line, field with label,
    masked field, move hint, discard question, errors, notice, empty draft)
    and frames from 40x10 to 200x40 never wider than the frame.
15. [x] Library hint `e edit`; Library render tests updated.

## 7. Docs, version and archive

16. [x] README editor section and Keys table row. Version: no bump; the
    parent pull request's unreleased 0.3.0 covers this change (first bumped to
    0.4.0, reverted in review).
17. [x] Run typecheck, lint:strict, format:check, deadcode, deps:check, build,
    unit tests and the touched integration tests; self-review the diff.
18. [x] Merge the deltas into `openspec/specs/` and archive this change.

## 8. Review fixes

19. [x] RED/GREEN: `LibraryService.openForEdit(folder)` and `saveSteps` by
    folder: a folder whose JSON slug names another recording saves only into
    itself; a hand-added unknown key is refused; a retry after a failed
    `script.mjs` write succeeds.
20. [x] Thread `EditableRecording` through the port, composition, editor flow,
    reducer and screen; update fakes and tests.
21. [x] RED/GREEN: `no-opener` tab-order problem and `hasOpener`; refused move
    and delete in the reducer; `no opener` in the navigation column.
22. [x] RED/GREEN: bracketed paste on enter, off on restore; the controller
    drops non-typing intents inside a paste.
23. [x] RED/GREEN: the empty-draft hint offers undo only with history.
24. [x] Strengthen the undo-limit test so keeping the oldest drafts fails.
25. [x] Version back to 0.3.0; README, design, tasks and specs (delta and
    canonical) updated; gates rerun.

## Apply notes

- Strict TDD: every RED was seen failing for the right reason (missing module,
  `saveSteps is not a function`, failing assertions) before its GREEN.
- Commits: `8cc4ae3` (1-2), `8bdbbac` (3-4), `386ec83` (5-8), `b8385b1`
  (9-15), `fc39f84` (16), then the archive commit (18).
- Gates run on the final tree: typecheck, lint:strict, format:check, deadcode,
  deps:check, build, `vitest run tests/unit` and
  `tests/integration/composition/create-app-services.test.ts`, all green.
- Design reconciliation is recorded in design.md, "Apply reconciliation".
- Review fixes (19-25): every RED was seen failing first (`openForEdit is not
  a function`, `expected null to deeply equal { kind: 'no-opener' }`, the paste
  tests failing without the controller change, the empty hint). The undo-limit
  test was checked by mutation: `slice(0, UNDO_LIMIT)` now fails it.
