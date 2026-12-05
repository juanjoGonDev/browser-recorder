# Tasks: review4-tui-fixes

- [x] 0. Plan: proposal, tasks and delta specs.
- [x] 1. D4-3: `fitBody` restores blocks that fit again after a larger drop; the
      Library notice is shortened to the room left and keeps the list visible.
      RED: unit case for `fitBody`; frames with 3 AEAT origins at 40x10 and 12
      short origins at 80x10.
- [x] 2. D4-1: the Certificates list uses `fitBody` with the error required; no
      empty-state line when listing failed. RED: 40x10 frames for `key-missing`
      on open, browse and rename.
- [x] 3. D4-2: replay header uses `fitBody`; failure rows required; run log
      shortened then dropped. RED: 40x10 and 80x10 with global-install and nvm
      paths, a warning and a two-row failure.
- [x] 4. D4-4: a wide caution keeps its tail. RED: 80x24 and 40x10 replay frames
      with a 55-character label.
- [x] 5. D4-5: `~` and reason first in the two file failures. RED: 40x10 import
      form with a 126-character iCloud path.
- [x] 6. D4-6: the Library certificate cell grows and keeps the distinguishing
      part. RED: two near-identical labels at 80 and 200 columns.
- [x] 7. Docs: README paragraphs that quote the changed behaviour.
- [x] 8. W1: a duplicate-marked certificate label is cut in the middle, so two
      duplicates that differ at their end render differently; the delta
      requirement is narrowed to what can hold. RED: `PERSONAL (2)` against
      `EMPRESA (2)` at 60, 70, 80, 100 and 120 columns.
- [x] 9. W2: the notice advice survives an error and an empty Library; the
      empty Library fits its body. RED: 40x10 with a two-row error, key-missing
      at 50 to 80 columns, the empty Library at 40x10.
- [x] 10. W3 and S2: MODIFIED blocks for the notice requirement, the real vault
      errors requirement and certificate-vault typed import failures.
- [x] 11. W4 and S3: tests for the run log rank, the highest-rank-first
      restore, the spacer guard and the comfortable name width; each fails
      when its production line is mutated.
- [x] 12. W5: the pure rendering scenario renders a replay with a run folder.
- [x] 13. W6: Library rename mode shows its error inline. RED: 80x24 and 40x10
      rename frames with the collision error.
- [x] 14. S1, S4, S5, S9: README path wording, stale comment, exact assertions,
      and test files named after their module.
- [x] 15. S6: not done on purpose (see apply-progress): wrapping the profile
      note or shortening the import hint would make those lines drop in more
      frames than before.
- [x] 16. S8: TDD evidence table in apply-progress.md.


## Round 3: layout invariants (verify round 2 findings N1 to N7, S-a to S-d)

- [x] 17. `fitBody` ranked forms: a block offers smaller forms, fullest first,
      each given up at its own rank; anything given up that fits again is put
      back, fuller forms included. `cuttableBlock` lets required text keep its
      first rows with a visible `…`. RED: `fit-body.test.ts` form, cut and
      seeded no-overflow and no-waste cases.
- [x] 18. Wrapping in one pass and a word-by-word row count, so the notice
      search and the property test stay fast. RED: `wrap-text.test.ts`
      seeded equivalence of `wrapWord`/`rowsAt` with `wrapText`.
- [x] 19. N1, N7: the notice is one block with ranked forms (whole, origins
      cut, advice alone, one line); the precomputed budget is gone. RED:
      `notice-fit.test.ts` (forms, exact cut against a real-wrap oracle),
      Library frames that keep an origin beside a two-row error and the
      empty-state hint beside a long notice.
- [x] 20. N2, N3, N6, S-c, S-d: the Library requires the target of the next
      key (selected row in browse, rename field, delete question, every picker
      field Enter saves); a long error is cut with `…` and a target never is;
      the delete question keeps `[y/N]` and cuts the name. RED: `library-targets-frame.test.ts`,
      updated `library-notice-error-frame.test.ts`.
- [x] 21. N3 and N2 on Certificates: the selected row is required in browse,
      the delete question in delete mode, and the error is cut with `…`. RED:
      three `certificates-frame.test.ts` cases.
- [x] 22. Invariant 2 on the forms: the import and new recording forms cut an
      error taller than the body with `…`. RED: two
      `minimum-size-forms.test.ts` cases.
- [x] 23. Property test `layout-invariants.test.ts`: fixed seed, 40 to 200
      columns by 10 to 40 rows, Library, Certificates and picker states;
      asserts invariants 1, 2, 4 and 5. RED on 194aa6c for N2, N3, N6 and N7.
- [x] 24. N5: mutants adjusted to the new design each fail a test; frames
      keep the row that rename and delete act on ahead of the column header.
- [x] 25. S-a: exact W1 wording with a seeded test of the cut rule.
- [x] 26. Spec consistency: the delta agrees with the main "selection
      visible" scenario, MODIFIED headers match the main spec with every
      scenario, the invariants are an ADDED requirement.
- [x] 27. N4: README notice paragraph states the forms, the order and the
      hidden-notice case exactly.
- [x] 28. S-b: TDD evidence rows for 0f3a8c8 and every round-3 commit.


## Round 4: verify round 3 findings W-A to W-E, S5, S7

- [x] 29. W-A (listing): a failed listing never claims the library is empty.
      `library-listing-failed` sets the error and `isListingFailed`;
      `library-loaded` clears it; the empty body then leaves out "No
      recordings yet." and its hint. RED: reducer, flow and frame cases.
- [x] 30. W-A (notice): a notice stays until a frame has drawn it. The
      Library view reports `isNoticeDrawn`; the session dispatches
      `library-notice-drawn` after the draw; a key closes the notice only
      then. RED: fit-body tags, library view, session and controller cases.
- [x] 31. W-B: the Certificates delete question cuts the label by display
      width with `…` so `[y/N]` stays at 40x10 and 41x10, with and without
      an error. The seeded layout property test gets double-width labels.
- [x] 32. W-C: the rename field keeps its edited end and cursor in the
      Library and in Certificates; the position gives way first, then the
      value start is cut with a leading `…`. Tests check end and cursor.
- [x] 33. W-E, S5, S7: a Certificates test pins the selected row over the
      header outside browse mode (kills `SELECTED_RANK = 1`); a Library test
      pins the picker note against the question; `isCut` checks the error's
      own last row.
- [x] 34. W-D and the W-A spec contradiction: MODIFIED blocks in the delta
      for the main import, picker and resize rules; the notice rules agree
      (a key closes a notice only after it was drawn). Round-4 notes in
      apply-progress.

## Round 5: verify round 4 findings W4-1 to W4-3, S-1 to S-7

- [x] 35. W4-1: a notice no frame has drawn survives every key that leaves the
      Library. The app state holds it as `pendingCertificateNotice` when the
      screen leaves the Library, and the next Library screen shows it (not
      drawn yet). Unit tests cover Esc, `n`, Enter, `p` and `t` plus an
      integration test (save at 30x8, Esc, resize, reopen).
- [x] 36. W4-2 and S-6: the Certificates delete question wraps the whole label
      first and falls back to a label cut to one row (no space before `…`) only
      when the rows run out. `[y/N]` always stays.
- [x] 37. S-1: the rename window keeps at least the character before the
      cursor in view.
- [x] 38. S-2, S-3, S-5: pins. A `run-tui-app` notice case, a probe-against-
      frame test at the 40x10 boundary, a failed listing keeps the entries,
      `certificates-frame` uses the tight `isCut`.
- [x] 39. S-4: the property test seeds a double-width Library rename value, a
      mid-value cursor and a failed listing.
- [x] 40. W4-3 and S-7: README, proposal and apply-progress describe round 5.

