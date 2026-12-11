# Tasks: MCP clients edit recordings safely

Delivery: one pull request from `feat/mcp-recording-editing` onto
`feat/mcp-recording-insight`. At most 95 changed paths against it. Strict
TDD per task: RED (failing for the right reason) → GREEN → triangulate →
REFACTOR. Commit per work package, Conventional Commits, no AI attribution,
`LEFTHOOK_EXCLUDE=test-coverage`. Merge the parent first.

## WP1. Cross-process writes (commit: `feat: serialize recording writes across processes`)

1. [x] Move the lock to `src/shared/adapters/file-lock.ts` with its tests;
   the client store uses it unchanged (its tests stay green).
2. [x] RED/GREEN: `LibraryService` deps gain the lock; every write of
   `recording.json` holds it; the `saveSteps` content check runs under it.
3. [x] Integration (`tests/integration/script-library/cross-process-save.test.ts`):
   two Node processes save at once; one lands, one is refused, the file is
   whole; an abandoned lock is taken over.

## WP2. Strict validation and diff (commit: `feat: validate client-written steps strictly`)

4. [x] RED/GREEN: `parse-events-strict.ts` and `strict-targets.ts`: one
   case per step kind for unknown keys, missing keys, lengths, offsets,
   page ids, URL schemes, locators; at most one problem per step, 20 in all.
5. [x] RED/GREEN: `step-diff.ts`: pairing by index then content, add, remove,
   change, move, 200-line cap, no fill value or URL query in any line.

## WP3. History, undo and restore (commit: `feat: keep a history of recording changes`)

6. [x] RED/GREEN: `history-entry.ts` (shape, parse tolerant of damage) and
   `file-system-history.ts` (write, list newest first, keep 20, skip damaged).
7. [x] RED/GREEN: `recording-edits.ts`: `check`, `replace` (revision check,
   history, write), `undo` (newest non-undone update of the client, revision
   rule, walk back), `restore`, `changes`; listing ignores `history/`.

## WP4. MCP tools (commit: `feat: let MCP clients validate, update and undo recordings`)

8. [x] RED/GREEN: `masked-fields.ts` and `resolve-masked.ts`: same kind,
   whole field, sensitive fill, origin pinning over the payload, unknown keys,
   unused-key warnings; results never contain a stored value.
9. [x] RED/GREEN: `editing-tools.ts` definitions and schemas (`Masked` in
   `step-schemas.ts`), `editing-handlers.ts`, the gate, activity summaries,
   structured tool errors for invalid and stale.
10. [x] RED/GREEN: `mcp-editing.ts` in composition: lock, hash, resolve,
    validate, render, history, write; guide section on the edit loop.

## WP5. TUI Changes view (commit: `feat: show and restore recording changes in the TUI`)

11. [x] RED/GREEN: `reduce-changes.ts` (list, detail, y/n restore, errors),
    keymap `h`, `changes-flow.ts`, `AppServices.library.changes/restore`.
12. [x] RED/GREEN: `changes-screen.ts` rows and detail within 80 columns,
    sanitized; MCP hint line.

## WP6. Proof, docs and archive

13. [x] E2E (`tests/e2e/mcp-server.test.ts`): a client adapts the booking
    recording with validate and update, replays it with `from`, the password
    placeholder survives, a stale update is refused, undo restores.
14. [x] README (editing over MCP, the Changes view); SECURITY.md (edit
    grant, placeholders, origin pinning, history files hold plaintext).
15. [x] Gates, self-review, release impact check (no bump inside 0.3.0).
16. [x] Merge the deltas into `openspec/specs/mcp-server`,
    `openspec/specs/script-library` and `openspec/specs/tui`; archive.

## File forecast (≈ 70 of 95)

Source (34):

- `src/shared/adapters/file-lock.ts` (A)
- `src/script-library/domain/`: `parse-events-strict.ts`, `strict-targets.ts`,
  `history-entry.ts`, `step-diff.ts` (A)
- `src/script-library/application/`: `library-service.ts`,
  `ports/recording-repository.ts` (M); `recording-edits.ts` (A)
- `src/script-library/adapters/`: `file-system-recording-repository.ts` (M);
  `file-system-history.ts` (A)
- `src/mcp-server/domain/`: `tool-catalog.ts`, `tool-arguments.ts`,
  `step-schemas.ts`, `editing-guide.ts`, `recording-view.ts` (M);
  `editing-tools.ts`, `masked-fields.ts`, `resolve-masked.ts` (A)
- `src/mcp-server/application/`: `tool-calls.ts`, `ports/recorder-tools.ts`
  (M); `editing-handlers.ts` (A)
- `src/mcp-server/adapters/node-client-store.ts` (M)
- `src/composition/`: `mcp-recorder-tools.ts`, `create-app-services.ts` (M);
  `mcp-editing.ts` (A)
- `src/tui/`: `domain/app-state.ts`, `domain/app-action.ts`,
  `domain/intent.ts`, `domain/keymap.ts`, `application/ports/app-services.ts`,
  `application/screen-router.ts` (M); `domain/reduce-changes.ts`,
  `application/changes-flow.ts`, `render/screens/changes-screen.ts` (A)

Tests (25): 12 new unit files, 10 updated, the cross-process integration
test, the e2e update, one support builder.

Docs (11): the archived change (proposal, design, tasks, three spec deltas),
three main specs, README.md, SECURITY.md.

## Apply notes (reconciliations)

- The Changes view lives on `AppServices.mcp` (`changes`, `restore`) rather than
  `AppServices.library`: the MCP screen already owns that port and its wiring.
- Restore in the Changes view is `r` (the delta said `u`, which clashed with
  nothing but read worse next to `r` restore in the hints); the detail cuts long
  diffs with "and N more" instead of scrolling. The tui delta was corrected.
- `replay_recording` has no `from` argument in this codebase, so the end-to-end
  test replays the whole recording.
- Undo rule: the newest live change (skipping undo entries and the entries they
  undo) must be an `update` by the calling client and its `toRevision` must equal
  the current revision.
- The 95-file budget was kept by merging small test files and support fakes.
