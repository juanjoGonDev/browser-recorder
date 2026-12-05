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

