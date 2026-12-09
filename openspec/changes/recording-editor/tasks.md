# Tasks: recording editor

Delivery: single pull request on `feat/recording-editor`, stacked on
`feat/recording-restart-pause`; at most 95 changed paths. Every behavior task
is RED (failing test seen) → GREEN → triangulate → REFACTOR.

## 1. Shared step kinds

1. [ ] RED: `tests/unit/shared/step-kinds.test.ts` pins `isFollowUp`,
   `isPassive` and the new `armsNavigation` (click arms; hover, scroll,
   wait-for-url, dialog and page-opened do not).
2. [ ] GREEN: move `step-kinds.ts` to `src/shared/domain/`, add
   `armsNavigation`, use it in `generate-script`; golden script tests stay green.

## 2. Library service saveSteps

3. [ ] RED: `tests/unit/script-library/library-service-save-steps.test.ts`:
   saved steps reload with the other fields kept and the script regenerated;
   changed on disk refused with nothing written; invalid event refused with
   nothing written; a second save from the returned recording succeeds.
4. [ ] GREEN: `LibraryService.saveSteps`; `writeFiles` returns the stamped
   recording.

## 3. Draft domain

5. [ ] RED/GREEN: `editor-input` (pause parsing with `.` and `,`, bounds,
   seconds formatting, http/https URL check).
6. [ ] RED/GREEN: `edit-steps` (pause before, delete, swap up/down, set pause,
   set fill text, set URL) with the timing rules of design.md, including the
   first step, the last step and a legacy decreasing pair.
7. [ ] RED/GREEN: `page-order` (before open, never opened, after close, tab 1
   needs no opening step).
8. [ ] RED/GREEN: `step-navigation` (loads, reloads, history, tabs, navigates
   and `after #N`, passive steps ignored, per-tab triggers, no trigger).

## 4. Editor state machine and keys

9. [ ] RED/GREEN: `editor-state` + `reduce-editor` via `appReducer`: open,
   select, delete, move session as one undo, edits (text, masked text, URL,
   pause, invalid input, unchanged value), undo limit, tab-order refusal,
   discard question, saved, failure, notice, dirty after undoing everything.
10. [ ] RED/GREEN: `keymap-editor` for every mode and the Library `e` key.

## 5. Flow, wiring and port

11. [ ] RED/GREEN: controller tests: `e` opens the selected recording; `s`
    saves through `saveSteps` with the opened recording; failure shown inline;
    nothing to save; Esc with and without changes; `y`/`n` on the question;
    Enter applies an edit; an unreadable entry does not open.
12. [ ] GREEN: `AppServices.library.saveSteps`, composition wiring with an
    integration test through `createAppServices`, and the fake services.

## 6. Rendering

13. [ ] RED/GREEN: `editor-rows` columns, narrow plans, masked summary, warning
    `no trigger`.
14. [ ] RED/GREEN: `editor-screen` per mode (detail line, field with label,
    masked field, move hint, discard question, errors, notice, empty draft)
    and frames from 40x10 to 200x40 never wider than the frame.
15. [ ] Library hint `e edit`; Library render tests updated.

## 7. Docs, version and archive

16. [ ] README editor section and Keys table row; bump version to 0.4.0.
17. [ ] Run typecheck, lint:strict, format:check, deadcode, deps:check, build,
    unit tests and the touched integration tests; self-review the diff.
18. [ ] Merge the deltas into `openspec/specs/` and archive this change.
