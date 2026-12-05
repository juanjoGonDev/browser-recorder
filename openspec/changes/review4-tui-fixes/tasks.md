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
