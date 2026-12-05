# Apply progress: review4-tui-fixes

All tasks are done (0 to 40). Work ran in five rounds: round 1 (D4-1 to
D4-6), round 2 (the verify findings W1 to W6 and S1 to S9), round 3 (the
round-2 verify findings N1 to N7 and S-a to S-d, closed through layout
invariants), round 4 (W-A to W-E, S5, S7) and round 5 (W4-1 to W4-3 and S-1 to
S-7).

## TDD evidence

RED means the new or changed test run against the parent `src` of the fix.
Round 1 evidence comes from the verify report's RED replay.

### Round 1

| Finding    | Commit  | RED test                                                                              | Failure                                                                                                                                |
| ---------- | ------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| D4-3       | 5f6ba3d | `notice-fit.test.ts`, `fit-body.test.ts` restore case, `library-notice-frame.test.ts` | `notice-fit` module missing; `fitBody` gave `[]` instead of `['header','status','row1','row2']`; both long-notice frames lost the list |
| D4-1       | 73f2400 | `certificates-frame.test.ts`                                                          | 4 of 5 fail: vault recovery text cut, "No certificates yet." shown after a failed listing                                              |
| D4-2       | e54c4d5 | `replay-failure-priority.test.ts`, `run-log-lines.test.ts`                            | 5 of 7 fail: failure rows and run folder name lost; `run-log-lines` module missing                                                     |
| D4-4, D4-5 | 159512c | `expiring-caution-frame.test.ts`, `file-failure-frame.test.ts`                        | 10 failures: caution width 101 > 40, `5 days.` missing, old `cannot be read` wording                                                   |
| D4-6       | 609d771 | `library-certificate-cell.test.ts`, `fit-label.test.ts`                               | 15 of 16 fail: missing functions, identical 28-cell cells                                                                              |

### Round 2

| Finding                | Commit              | RED test                                                                                                                  | Failure                                                                                                                             |
| ---------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| W1                     | 25cdc2d             | `library-certificate-cell.test.ts` "differ at their end apart at 60/70/80/100/120 columns"                                | `expected '! JUAN JOSE G… (2) (expired)' not to be '! JUAN JOSE G… (2) (expired)'`                                                  |
| W1                     | 25cdc2d             | `fit-label.test.ts` exact `fitDistinct` cases                                                                             | cut kept the start of the base and lost its end                                                                                     |
| W2                     | fb33894             | `library-notice-error-frame.test.ts` (40, 41, 42, 45 columns at 10 rows; vault error at 50 to 80; empty library at 40x10) | `expected ' Library Name Duration Steps recorded…' to contain 'assign it with c in the Library.'`                                   |
| W2                     | fb33894             | `notice-fit.test.ts` "keeps the whole advice even when the rows are fewer than it needs"                                  | `expected 2 to be greater than 2` (rows were cut)                                                                                   |
| W2                     | fb33894             | `notice-fit.test.ts` "cuts every origin when only the advice fits"                                                        | `expected '! https://site0.example.test, https…' not to contain 'https://'`                                                         |
| W6                     | fb33894             | `library-rename-error-frame.test.ts` at 80x24 and 40x10                                                                   | `expected ' Library Name Created Browser Duratio…' to contain '✖ A recording named "Invoices"'`                                     |
| W4                     | 06abaef             | `replay-failure-priority.test.ts` run folder beats warnings                                                               | mutant `RUN_LOG_RANK = 1`: 1 failure (`Run log:` missing)                                                                           |
| W4                     | 06abaef             | `fit-body.test.ts` two highest-rank-first cases                                                                           | mutant restoring lowest rank first: 2 failures                                                                                      |
| S3                     | 06abaef             | `fit-body.test.ts` spacer never put back                                                                                  | mutant without the spacer guard: 1 failure                                                                                          |
| S3                     | 06abaef             | `library-rows.test.ts` `planColumns`                                                                                      | mutant `COMFORTABLE_NAME_WIDTH = 10`: 1 failure                                                                                     |
| W5                     | 06abaef             | `render-app.test.ts` replay with a run folder                                                                             | not RED-able: it pins existing behaviour, and it asserts the run folder is in the frame so it is not vacuous                        |
| W3, S1, S2, S4, S5, S9 | docs and test files | no behaviour change                                                                                                       | exact-content assertions replace the bounds; spec blocks carry every scenario                                                       |
| W2 follow-up           | 0f3a8c8             | `library-notice-error-frame.test.ts` (40, 41, 42, 45 columns with a two-row error; vault error at 60, 70, 80)             | replayed against its parent ff7b913: 7 of 11 fail, `expected ' Library recorded timing · 1/2 ✖ Rena…' to contain '❯ Checkout AEAT'` |

### Round 3

RED runs the commit's tests against the parent commit's `src/tui`. The
property test is replayed against the `src/tui` of 194aa6c.

| Finding                      | Commit           | RED test                                                                                    | Failure                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------- | ---------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Invariants 2, 3, 5 (engine)  | e4c0fab          | `fit-body.test.ts` form, cut and seeded cases                                               | 10 of 21 fail: `expected [] to deeply equal [ 'short0', 'short1', 'short2', …(1) ]`, `expected [ 'full0', … ] to deeply equal [ 'short0', … ]` (no fuller form put back), `cuttableBlock is not a function`, `chooseForms is not a function`                                                                                                                                                                                                                                                                                                             |
| Speed of the fit             | 6a826cd          | `wrap-text.test.ts` seeded `wrapWord`/`rowsAt` equivalence                                  | 1 fails: `wrapWord is not a function`. The property test went from about 45 s to about 1.5 s; the worst `noticeBlock` call from 153 ms to 1.45 ms                                                                                                                                                                                                                                                                                                                                                                                                        |
| N1, N2, N3, N6, N7, S-c, S-d | a73d24f          | `notice-fit.test.ts`, `library-targets-frame.test.ts`, `library-notice-error-frame.test.ts` | 24 of 34 fail: `expected ' Library ✖ EACCES: permission denied,…' to contain '❯ Checkout AEAT'`; `… to contain 'Profile Copy of Person 1'`; `… to contain 'Certificate FNMT person'`; `expected ' Library ! https://www1.agenciatribut…' to contain 'No recordings yet.'`; `expected ' Library ✖ Rename failed: the name is…' to contain '! https://secure.test asked for a'`; `… to contain 'Delete "Presentación'`; the rename field and the cut marker missing (`expected false to be true`); `noticeBlock is not a function` for the 12 notice cases |
| N2, N3 on Certificates       | 2abcca9          | three `certificates-frame.test.ts` cases                                                    | 3 of 8 fail: `expected ' Certificates ✖ EPERM: operation not …' to contain '❯ Represen'`; no cut marker inside the body (`expected false to be true`, twice)                                                                                                                                                                                                                                                                                                                                                                                             |
| Invariant 2 on the forms     | cc26e41          | two `minimum-size-forms.test.ts` cases                                                      | 2 of 12 fail: the error overflows the 10-row frame with no `…` row (`expected false to be true`)                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Invariants 1, 2, 4, 5        | cfec278          | `layout-invariants.test.ts` against 194aa6c                                                 | 6 of 7 fail: 181 Library frames lose a target (`❯` x16, `Rename:` x3, `Browser` x27, `Profile` x24, `Certificate` x32, `Origins` x12, `[y/N]` x67); 6 Certificates frames lose `❯`; 31 frames overflow; 198 errors are neither whole nor cut with a marker; the empty Library loses its message x7 and its hint x7; the maximality test cannot run (`libraryBlocks is not a function`). The Certificates maximality test passes on the base: it guards a regression and fails on mutant M25                                                              |
| N5, S-a                      | 9fd2505          | `fit-label.test.ts` exact cut, two `library-targets-frame.test.ts` frames                   | pins existing behaviour, so RED by mutation: `headCells = floor(...)` and a tail one cell short each fail the exact-cut test; `SELECTED_ROW_RANK = 1` and `HEADER_RANK = 6` each fail both frames                                                                                                                                                                                                                                                                                                                                                        |
| Invariant 3 at 40x10         | 73d3c92          | `library-notice-error-frame.test.ts` 40x10                                                  | pins existing behaviour: the notice is not drawn when the vault error and the selected row fill the body                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| N4, spec consistency         | 442722b, b203253 | docs only                                                                                   | no behaviour change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

### Round 3 mutants (N5)

Each mutant edits one line of the HEAD sources; the TUI unit tests and the
certificate-messages tests run, then the file is restored.

| Mutant                                                                                 | Result                                                                                                                  |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| M1 `RUN_LOG_RANK = 1`                                                                  | killed (1)                                                                                                              |
| M2 restore lowest rank first                                                           | killed (4)                                                                                                              |
| M3 restore spacers too                                                                 | killed (1)                                                                                                              |
| M4, M5 `COMFORTABLE_NAME_WIDTH` 10 and 30                                              | killed (1 and 2)                                                                                                        |
| M6 no restore at all                                                                   | killed (7)                                                                                                              |
| M7 selected row not required in browse (adjusted: it is required now)                  | killed (5)                                                                                                              |
| M7b `SELECTED_ROW_RANK = 1` outside browse                                             | killed after 9fd2505 (2)                                                                                                |
| M8 `HEADER_RANK` above the selected row                                                | killed after 9fd2505 (2)                                                                                                |
| M9 `PROMPT_RANK = 3`                                                                   | killed (1): the picker question outlives the selected row                                                               |
| M10' notice advice below the header (adjusted: the notice budget is gone)              | killed (9)                                                                                                              |
| M11' notice origins above the selected row (adjusted, same reason)                     | killed (2)                                                                                                              |
| M12 rename error hidden again                                                          | killed (5)                                                                                                              |
| M13' notice offers no shortened origins (adjusted)                                     | killed (11)                                                                                                             |
| M13b notice cut glued to the next word                                                 | killed (3)                                                                                                              |
| M14 empty-body notice rank 1                                                           | equivalent in the new design: the message and the hint already outrank the notice, so ranking it lower changes no frame |
| M14' empty-body notice above the message (the meaningful version of M14)               | killed (1)                                                                                                              |
| M15 empty-body error droppable                                                         | killed (3)                                                                                                              |
| M16 `fitDistinct` cuts the end again                                                   | killed (8)                                                                                                              |
| M17 `POSITION_RANK` above the selected row                                             | equivalent in the new design: the position rank is used only in browse mode, where the selected row is required         |
| M18 rename status at the position rank                                                 | killed (2)                                                                                                              |
| M19' empty-body notice offers only its one-line form (adjusted from "fitted to 1 row") | killed (4)                                                                                                              |
| M20 required text never cut                                                            | killed (13)                                                                                                             |
| M21 cut without a marker                                                               | killed (13)                                                                                                             |
| M22 unfocused picker field droppable                                                   | killed (4)                                                                                                              |
| M23 delete name not cut                                                                | killed (2)                                                                                                              |
| M24 selected certificate droppable in browse                                           | killed (2)                                                                                                              |
| M25 Certificates window one row short                                                  | killed (1)                                                                                                              |
| M26 Library window one row short                                                       | killed (1)                                                                                                              |
| M27, M28 form errors not cuttable                                                      | killed (1 each)                                                                                                         |
| M29 a smaller form may give way before a fuller one                                    | killed (1)                                                                                                              |

## Decisions

- W1: `fitDistinct` now cuts the middle of the label before a ` (n)` marker
  (`fitLabel` stays for the Certificates list and the certificate picker). The delta requirement no
  longer promises that every pair of different labels differs: labels that
  differ only in the middle can still collide on a narrow cell.
- W2: `fitNotice` never cuts the advice. When the rows left are fewer than the
  advice needs it returns the advice with no origins and `fitBody` decides what
  gives way: the error is required, the notice outranks the status line, the
  column header and the rows. Limit: the six-row vault error at 40x10 leaves no
  room for the advice (7 body rows), so the error wins; the delta says so.
  The empty Library now goes through `fitBody` (new
  `src/tui/render/screens/library-empty-body.ts`) with an always-wrapped error.
- W2 follow-up: promoting the advice alone made the selected row vanish in far
  more error frames (the probe counted 7,176 against 960 before). The Library
  now ranks the selected row above the column header and the position line, and
  a status line that holds a prompt or an error above the notice, so only a
  frame whose error and advice fill the body loses its row.
- W6: Library rename mode wraps its error below the status line, as the
  Certificates rename does. The status line keeps its normal rank.
- S2: MODIFIED blocks for `Real vault errors fit the minimum size` (a typed path
  quoted by `file-missing` or `file-denied` may be cut; the reason and recovery
  text are always whole) and certificate-vault `Typed import failures` (the path
  shows `~`).
- S6 skipped: wrapping the profile note or shortening the import hint adds rows
  or changes copy, so those lines would drop in frames that show them today
  (clipped with `…`). The verify report calls it cosmetic.
- S7: no change, as agreed.

## Round 3 probes

The round-2 Library probe, adapted to the forms (it no longer imports
`fitNotice`), renders 159,348 Library frames on git-archive exports of 194aa6c
and of this branch: 14 widths from 40 to 200 columns, 7 heights from 10 to 24
rows, every mode, six errors and eight notices. It stays outside the repo.

| Check                                                                                      | 194aa6c | round 3 |
| ------------------------------------------------------------------------------------------ | ------- | ------- |
| Selected row lost in browse mode (Enter acts on a hidden row)                              | 4,914   | 0       |
| Rename field lost                                                                          | 504     | 0       |
| A picker field that Enter saves lost                                                       | 9,180   | 0       |
| Notice with no origin although the same rows hold one                                      | 10,962  | 0       |
| Empty Library message or hint lost although they fit beside the error                      | 1,224   | 0       |
| Body taller than the frame                                                                 | 2,280   | 0       |
| Error clipped without a marker (the frame box clips the overflow)                          | 2,280   | 0       |
| Error cut after its first rows with a visible `…`                                          | 0       | 4,512   |
| A dropped or shortened block that the free rows could show (exact check, this branch only) | n/a     | 0       |

By design, more frames now drop the column header (23,976 to 26,712) and the
picker question (6,096 to 5,832, 912 of them new), because the targets of the
next key outrank them. The selected row is still left out in 7,218 frames
outside browse mode, where the target is the rename field, the delete question
or a picker field. Lines wider than the body grow from 21,442 to 22,826: the
picker profile line and note were already wider than a 40-column body (S6) and
are now kept in more frames.

## Round 3 decisions

- Invariants instead of cases. `fitBody` now takes ranked forms: a block steps
  down to each smaller form at that form's rank and is dropped at its own rank
  after its smallest form. Anything given up that fits again is put back,
  highest rank first, fuller forms included, so the body never shows less than
  it could (invariant 5). `cuttableBlock` gives required text, an error, cut
  forms that keep its first rows and end with `…`; they are used only after
  every droppable block is gone, and never on a target (invariant 2).
- The notice is one block whose forms are the whole notice, the origins cut
  to each smaller row count with the whole advice, the advice alone and one
  line. The precomputed `KEPT_ROWS`/`MIN_NOTICE_ROWS` budget is gone (N1, N7).
  The cut search counts rows word by word with the wrap cursor and is checked
  against an oracle that wraps every cut for real.
- Library ranks: what the next key acts on is required (the selected row in
  browse, the rename field, the delete question, every picker field Enter
  saves). Then, from the first to give way: other rows (1), notice origins
  (2), column header (3), position (4), selected row outside browse (5),
  picker note (6), notice advice (7), picker question (8). The Library sizes
  its list window in two passes so a shortened notice never hides a row the
  frame could show.
- Empty Library: the error is required; the message (7) and the hint (6)
  outrank the notice advice (5) and origins (2), so they stay whenever they
  fit (N7 B). When the error, the message and the hint fill the body the
  notice is not drawn; any key still closes it.
- Delete question (S-c): `[y/N]` always stays; the name is cut with `…`, and
  the position is left out of the line when fewer than 8 cells of name would
  be left beside it.
- Kept on purpose: the new recording form keeps its contract (the focused
  field is required, unfocused pickers may drop) because the main spec needs
  the whole vault error at 40x10; the Certificates rename keeps the selected
  row droppable for the key-missing rename scenario; the replay failure is
  capped at three rows, so the replay screen is unchanged.
- Spec reconciliation: the delta no longer lets the selected row go, which
  agrees with the main "long lists scroll with the selection visible"; "the
  advice is kept" now means the advice in one of the four forms; the MODIFIED
  headers match the main spec and carry every scenario; the invariants are a
  new ADDED requirement.
- S-a: the W1 wording now states the exact cut (first `ceil((w - 1) / 2)`
  cells, `…`, last `floor((w - 1) / 2)` cells), so two cut labels render
  differently exactly when they differ within the kept cells; a seeded test
  checks both directions.

## Round 4 (verify round 3: W-A to W-E, S5, S7)

Tasks 29 to 34, one commit each, strict TDD (RED first, then GREEN, then the
gates `deps:check`, `deadcode`, and the hook: eslint, typecheck, build).

| Task | RED | GREEN | Triangulate | Refactor |
| --- | --- | --- | --- | --- |
| 29 failed listing | `library-listing-failed.test.ts`: 3 of 6 fail (no action, no flag, empty text shown) | `library-listing-failed` action, `isListingFailed`, empty body leaves out message and hint | still empty without the flag; unrelated error keeps the text | `emptyLibraryBody` removed (unused) |
| 30 notice drawn | `notice-drawn.test.ts` (15 fail: no `drawnTags`, `isNoticeDrawn`, action), controller and session cases | `tag` on blocks, `drawnTags`, `ScreenView.isNoticeDrawn`, `library-notice-drawn`, session probe, controller guard | dropped, smaller form, too small, empty Library, no notice | `contextOf` split out of `renderApp` |
| 31 delete label | 5 `certificates-frame` cases and the seeded property test fail with the CJK label | the label is cut with `clip` so the question starts on one row | 40 and 41 columns, with and without error, and a short CJK label stays whole | none |
| 32 rename field | `rename-row.test.ts` and 4 frame cases fail; the property test reports `rename end or cursor lost` | `renameRow` shared by Library and Certificates: position first, then a leading `…` | cursor far from the end, double-width value, color on | `renamePrompt` and `RENAME_LABEL` removed from the screens |
| 33 pins | pins pass on the fixed code; mutants `SELECTED_RANK = 1` and `PICKER_NOTE_RANK = 9` each fail one test | tests only | the error cut check now reads the error's own rows | `isCut` rewritten |
| 34 docs | n/a | MODIFIED blocks, notice rules agree | n/a | n/a |

Decisions:
- A notice is closed by a key only after a frame drew it. The render layer
  answers "was it drawn" (the Library view tags the notice block and reads
  the blocks `fitBody` kept); the composition injects that probe into the
  session next to `renderFrame`; the session dispatches
  `library-notice-drawn` after the write. A new notice resets the flag.
- A failed listing keeps the entries and sets `isListingFailed`; the empty
  Library then shows the error and the notice only. The next successful
  listing (the 2 second refresh) clears it.
- The Certificates delete label is cut to one row of the question so `[y/N]`
  stays; the usage sentence still wraps after it.
- Rename row: the position gives way first; then the start of the value is
  cut with `…`; with the cursor left of that window the window starts at the
  cursor and ends with `…`. Widths are counted in cells.
- Spec: MODIFIED blocks for "Self-refresh and live timeline", "Import
  certificate flow" and "Certificate picker" copy the main text with only the
  contradicting sentences changed; the notice rules say a notice stays until
  drawn.
- Not changed (out of scope): S1, S2, S3, S4, S6, S8. The new recording form
  is still not in the seeded test.

## Round 5 (verify round 4: W4-1 to W4-3, S-1 to S-7)

Tasks 35 to 40, strict TDD, the gates `deps:check`, `deadcode` and the hook
before every commit.

| Task | RED | GREEN | Triangulate | Refactor |
| --- | --- | --- | --- | --- |
| 35 pending notice | `tui-controller-notice.test.ts`: 5 leaving keys plus the reopen cases fail; the integration case (save at 30x8, Esc, resize, reopen) fails on the parent | `pending-notice.ts` (`carryNotice`) wrapped around `appReducer`; `AppState.pendingCertificateNotice` | Esc, `n`, Enter, `p`, `t`; a drawn notice is not brought back; several screens in between; `navigate` to the Library itself | none |
| 36 delete label | the 4 new `certificates-frame` cases fail (whole label, `(2)` marker, 27 to 60 characters, space before `…`) | the question is one block with two forms: whole label wrapped, then one-row cut; form rank 1, before any error cut | 40x10 pair of labels, 60 columns, double-width label with an ASCII space at the cut, an error beside a cut question | `deleteBlock` replaces `deleteLines` |
| 37 rename window | 3 `rename-row.test.ts` cases fail; the seeded property reports one frame | the window starts one character before the cursor; the end window needs the cursor past its first character | cursor 1 (no leading `…`), double-width character, every cursor position of a 50-character value | none |
| 38 pins | the `run-tui-app` case, the kept-entries case and the tight `isCut` pass on the fixed code; mutants `() => false`, `() => true`, an off-by-one row probe and a listing that clears the entries each fail one test | tests only | probe against frame at rows 8 to 24 and 40 columns, with a 194-character error | `isCut` copied from `library-targets-frame` |
| 39 seeds | the mid-value cursor frame found the edge-of-window case above | tests only | double-width and 13-character values, cursor at the end or inside, failed listing in 40% of empty Libraries with an error | `emptyViolation` split out |
| 40 docs | n/a | README, proposal, spec, design, this file | n/a | n/a |

Decisions:
- A notice no frame drew is parked in the app state when the screen leaves the
  Library and seeds the next Library screen, still undrawn. Only a key after a
  frame drew it closes the notice.
- The delete question has two forms: the whole label wrapped, then a one-row
  cut with no space before `…`. The cut comes before any error cut, so an error
  that fits beside the one-row question stays whole.
- The rename window keeps the character before the cursor, so the character
  Backspace deletes is visible; the end of the value may then give way to a
  trailing `…`.
- Round-5 probes at the last commit (215,000 frames, seed 77): height
  overflow, error lost, target lost, wasted rows, inversions, needless cuts
  and cuts without a marker all 0; delete label cut although the whole
  question fits 0 (was 2,777); character before the cursor hidden 0 (was
  1,689); failed listing saying "No recordings yet." 0; the notice probe
  disagreeing with the frame 0. The real-session probe shows the notice again
  after Esc, resize and reopen (S1 and S4 were lost before).
- Not changed (out of scope): S1 (origin cut to a scheme stub), S2, S3, S4,
  S6 and S8 of round 4 stay as recorded.
