```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:3861c0afd506e0058e3e96ca5777d5fa1c48c56eb8b580e301e118e55a59983a
verdict: pass_with_warnings
blockers: 0
critical_findings: 0
requirements: 13/15
scenarios: 79/80
test_command: BROWSER_RECORDER_SCRATCH_SWEPT=1 BROWSER_RECORDER_HEADLESS=1 npx vitest run --project unit tests/unit/tui tests/unit/composition/run-tui-app.test.ts && BROWSER_RECORDER_SCRATCH_SWEPT=1 BROWSER_RECORDER_HEADLESS=1 npx vitest run --project integration tests/integration/tui
test_exit_code: 0
test_output_hash: sha256:d9db0eb2e1d5436f60ae5ba583cef14f47926fc062b9252f8fba9b8983ca7b4b
build_command: pnpm build (not run, deferred to CI by owner instruction)
build_exit_code: 125
build_output_hash: sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
```

# Verify report (round 4): review4-tui-fixes

## Scope and method

- Tree under test: a `git archive` export of 1e1ec95 (PR #22, branch `feat/certificate-vault`) in `src/`. Baseline: the
  round-3 instrumented tree of 75e6b70.
- Round-4 commits: db743fe, a442f54, 5071b82, 085da21, 55f0a9d, 800ca7d and 13a607e.
- Strict TDD is active.
- Nothing was written in any repository worktree, nothing was committed or pushed, and no browser window was opened.
  No real browser profile, OS keystore or `recordings/` folder was read.
- The branch moved to e7a8814 while this run was going on (human-input r7 and ci-portability merges). Within the
  round-4 scope, those commits only add one line to `src/tui/domain/certificate-picker.ts` (the wildcard-host message)
  and its test. This report is about 1e1ec95.
- `gentle-ai sdd-verify-validate` does not exist in the installed gentle-ai 3.7.0 ("unknown command"). This report is
  persisted only because the caller asked for it, as in rounds 1 to 3.
- `build_exit_code: 125` and the empty-output hash mean "not executed". `pnpm quality`, `pnpm test:coverage`, the full
  `pnpm test` and `pnpm build` are left to CI by owner instruction.

## Verdict: PASS WITH WARNINGS (0 CRITICAL, 3 WARNING, 7 SUGGESTION)

Status of the round-3 warnings:

| Finding | Status | Evidence |
| --- | --- | --- |
| W-B | Closed for overflow | The round-3 repro now shows `[y/N]` and no overflow at 40, 41, 44, 48 and 50 columns. |
| W-C | Closed | |
| W-D | Closed | |
| W-E, S5, S7 | Closed | Mutants V15 and V17 are killed. `isCut` is tightened in `library-targets-frame`. |
| W-A | Only partly closed | A failed listing no longer says "No recordings yet.". A key inside the Library keeps a notice that no frame has drawn. But a key that leaves the Library still throws such a notice away unseen (W4-1). |

New since round 3:
- The W-B fix cuts the delete label even when there is room for all of it. That is a regression against 75e6b70
  (W4-2).
- README.md was not updated for round 4 (W4-3).

The round-3 property oracle at head finds no regression:
- height overflow: 23 at 75e6b70, 0 now;
- error lost: 0;
- target lost: 0;
- notice hidden while rows were free: 0;
- wasted rows, inversions and needless cuts: 0;
- rename cursor hidden: 11,659 at 75e6b70, 0 now.

The extended probe adds double-width labels, long and wide rename values with a random cursor, failed listings and a
check that the notice probe agrees with the drawn frame. It adds no violation either. The only exception is the
delete-label cut of W4-2.

Gates run:
- Unit, 69 files: 956/956 pass, exit 0.
- Integration, 2 files: 14/14 pass, exit 0.
- Scoped ESLint (`--max-warnings 0`) on the 27 changed TUI files: exit 0.

## Tasks

Tasks 0 to 34 are all checked (`tasks.md`). Each of the round-4 tasks 29 to 34 has matching code, tests or docs:

| Task | Commit | Code / test evidence |
| --- | --- | --- |
| 29 failed listing | a442f54 | `library-listing-failed` action, `isListingFailed`, `library-empty-body.ts:39-52`; `library-listing-failed.test.ts` (6) |
| 30 notice drawn | 5071b82 | `drawnTags` (`fit-body.ts:164-175`), `NOTICE_TAG`, `isNoticeDrawn` (`render-app.ts:80-91`), `markNoticeDrawn` (`tui-session.ts:41-53`), the guard in `library-flow.ts:63-70`, the wiring in `run-tui-app.ts:121`; `notice-drawn.test.ts` (10), controller and integration cases |
| 31 delete label | 085da21 | `certificates-screen.ts:118-135` (`clip`); 6 `certificates-frame` cases; seeded double-width label |
| 32 rename field | 55f0a9d | new `rename-row.ts`, used by both screens; `rename-row.test.ts` (6) and 4 frame cases |
| 33 pins | 800ca7d | tests only (V15, V17 killed); `isCut` rewritten |
| 34 docs | 13a607e | 3 new MODIFIED blocks; notice rules aligned; apply-progress round 4 |

`design.md` now exists (round-4 decisions). Coherence is checked below.

## Findings

### WARNING

- **W4-1. A notice that no frame has drawn is still thrown away by any key that leaves the Library.**
  - Where:
    - `src/tui/application/tui-controller.ts:116-119` skips the dismissal and then lets the key do its normal job.
    - Esc (`keymap.ts:47`), `n`, Enter/`p` and `t` then navigate away.
    - `app-reducer.ts:116-125` (`screenFor('library')`) builds a fresh Library screen with `certificateNotice: null`.
  - Spec: the MODIFIED requirement (delta tui:31) says "a notice that no frame has drawn stays until one does". The
    scenario "Notice not drawn yet" (delta tui:63-66) says "WHEN a key is pressed THEN the notice is kept".
  - The unit test `tui-controller-notice > keeps a notice that no frame has drawn, whatever the key` only tries `z` and
    Down.
  - Repro (`probes/notice-session.mts`, a real `runTui` on a fake terminal; output in `notice-session.out`):
    - S1:
      1. Record with requests `["https://secure.test"]`.
      2. Resize to 30x8 and press `s`. The save lands while the frame is too small, so the notice is not drawn.
      3. Press Esc.
      4. Resize to 80x24 and reopen the Library.
      - Observed: the Library shows no notice. The notice was never drawn and is gone.
      - Expected: the notice is still pending and the first frame that can draw it shows it.
    - S4: the same at 40x10 when the save is followed by a failing listing whose error fills the body (a 194-character
      iCloud EACCES path, `✖ EACCES … electrónica/browser-recorder/re…`). Esc, resize to 80x24, reopen: no notice.
  - Not a regression: before round 4 every key closed the notice. Data is kept: `certificateRequests` and the `c`
    prefill.
  - Fix:
    - either keep a pending notice outside the Library screen, so it survives navigation;
    - or narrow the spec sentence and the scenario to keys handled inside the Library and say what happens on leaving.
    - Add Esc to the "whatever the key" test.

- **W4-2. The Certificates delete label is cut at its end even when the whole question fits, so ` (2)` can be lost in
  an irreversible delete.**
  - Where: `src/tui/render/screens/certificates-screen.ts:118-135`. It always runs
    `clip(label, room - DELETE_FRAME_CELLS)`, whatever rows are free.
  - Spec:
    - delta tui:411, "Nothing dropped that fits": a shortened block must be shown fuller when the free rows can hold it;
    - delta tui:326: the label is cut "so `[y/N]` stays", but here `[y/N]` would stay anyway.
  - Regression: at 75e6b70 the whole label was wrapped.
  - Repro (`probes/delete-dup.mts`), labels `A = MARIA DEL CARMEN FERNANDEZ-RODRIGUEZ GARCIA` (43) and `B = A + " (2)"`
    (47, valid: at most 60). This is the duplicate form `suggestLabel` produces on a renewal.

    | Size | Label | Observed at head | At 75e6b70 |
    | --- | --- | --- | --- |
    | 60x24, 15 free body rows | B | `Delete "MARIA DEL CARMEN FERNANDEZ-RODRIGUEZ GARCIA…"? [y/N]` | `… GARCIA (2)"? [y/N]` |
    | 40x10 | A and B | Both read the same: `Delete "MARIA DEL CARMEN FERNAN…"? [y/N]` | Both whole, wrapped over two rows |

    At 40x10 only the selected row (`❯ MARI… (2) valid`) tells them apart, and that row gives way to an error.
  - Scope (extended probe, 40,000 Certificates frames): the label is cut while the whole question fits the free rows in
    2,777 frames. 1,511 of them are one-cell labels, 1,266 double-width.
  - Expected:
    - Give the question two forms: the whole label wrapped first, then the label cut to one row. `fitBody` would then
      cut only when the rows run out.
    - Or cut the middle and keep a ` (n)` marker, as `fitDistinct` does.
    - Add a test with a one-cell label of 27 to 60 characters and free rows.

- **W4-3. README.md (and proposal.md) still describe the round-3 notice and empty-Library behaviour.**
  - Where:
    - `README.md:304`: "Press any key to close it".
    - `README.md:314-316`: "the notice is not drawn, and the next key still closes it". Round 4 keeps it until it is
      drawn.
    - `README.md:310-312`: "No recordings yet." and its hint stay "whenever they fit". Not after a failed listing.
    - Also `openspec/changes/review4-tui-fixes/proposal.md:28-30`: "The notice keeps its 'any key dismisses it and
      acts' behaviour".
  - The round-4 range changes README.md only in the run-log redaction section.
  - Expected: say that a key closes the notice only once a frame has drawn it, and that a failed listing shows the error
    instead of "No recordings yet.". README N4 was a round-2 finding of the same kind.

### SUGGESTION

- **S-1. The rename window hides the character Backspace deletes.**
  - Where: `rename-row.ts:70-79`. With the cursor left of the end window, the window starts at the cursor, so the
    character before the cursor (the one Backspace deletes) is never visible. The end is hidden behind a trailing `…`.
  - Key-driven probe (`probes/rename-keys.mts`, 3,060 frames, Library and Certificates, 40 to 100 columns, CJK and long
    values; Left, Right, Backspace mid-value, wide typing):
    - 0 wrong windows, 0 lost cursors, 0 width errors;
    - but in 1,458 frames the character before the cursor is hidden;
    - example: `Rename: …▏年度版、更新済みです。追…` at `cur=45/59`.
  - The spec sentence "so the edited end and the cursor stay visible" (delta tui:409) does not cover this case.
  - Suggestion: keep at least one character before the cursor in view, and word the spec for a cursor away from the
    end.
  - There are no Home or End keys: `EDIT_KEYS` holds only Left, Right, Backspace and Ctrl+U.
- **S-2. The notice probe is not pinned in production wiring.**
  - At `run-tui-app.ts:121`, the mutants `isNoticeDrawn: () => false` and `() => true` pass all 970 tests. The first
    means no notice can ever be closed in the real app; the second brings W-A back.
  - Mutant A6 (the probe fits one row less than the renderer) also survives.
  - Suggestion: add a `run-tui-app` notice case, and a probe-against-frame test at the 40x10 vault-error boundary.
    The extended probe shows the real code agrees: 0 mismatches, and the check catches mutant A4 806 times.
- **S-3. "A failed listing keeps the entries" is not pinned.** This is a design decision. Mutant B4 (the failed
  listing clears the entries, `reduce-library.ts:31-41`) survives. A failing 2-second refresh could empty a shown list
  and no test would fail.
- **S-4. Gaps in the seeded property test (`layout-invariants.test.ts:205-209`).**
  - Library rename values are only `Checkout` and the 78-character name: no double-width value, and the cursor is
    always at the end.
  - The empty Library with `isListingFailed` is not seeded.
  - The scenario text lists double-width rename values for the run as a whole. My probe covers these cases with 0
    violations.
- **S-5. `certificates-frame.test.ts:26-27` still uses the loose `isCut`.** It matches any row ending in `…`. S7 was
  fixed only in `library-targets-frame`.
- **S-6. Cosmetic.**
  - A clipped delete label can keep a space before `…` (`Delete "JUAN JOSE GARCIA LOPEZ …"?`).
  - Mutant D9 survives. It removes the one-cell gap between the cursor and the position.
- **S-7. Stale intro in apply-progress.** `apply-progress.md:3-5` still says "All tasks are done (0 to 28)" and "three
  rounds".
- Carried and unchanged by design (apply-progress, round 4, "Not changed"):
  - S1: an origin cut to a scheme stub;
  - S2: the Library delete name is not monotonic;
  - S3: the new recording form hides unfocused pickers;
  - S4: the forms are not in the seeded test;
  - S6: wide picker lines. This includes the stale-assignment note, clipped to `! The assigned certificate is no …` at
    40 to 50 columns.

Observation, not a finding: a notice drawn at 80x24 and then hidden by a resize to 30x8 is closed by the next key
(notice-session S2). The spec allows it, because the notice was drawn once.

## Round-3 repros re-run at 1e1ec95

| Item | Status | Evidence |
| --- | --- | --- |
| W-A, listing | Closed | Real session at 40x10. A failed listing after a save (EACCES pnpm path, EPERM nvm path, EMFILE iCloud path) shows the error and `! Cert requested: see Certificates.`, and never `No recordings yet.` The next key closes the notice, which was drawn. The 2-second refresh keeps failing and re-shows the error. Probe `listingFailedClaimsEmpty`: 7,430 at 75e6b70, 0 now. |
| W-A, notice | Partly closed | `z` and Down keep an undrawn notice (unit and integration tests). Keys that leave the Library lose it (W4-1). |
| W-A, spec | Closed | delta tui:31, :63-66 and :282 agree: kept until drawn, closed by a key after that. |
| W-B | Closed for overflow | `probes/cert-delete.mts`: 0 frames with body > 7 or without `[y/N]` (59-character CJK label and 60-character unbroken label; 0, 1 and 3 users; 40, 41, 44, 48 and 50 columns). Probe `hOver`: 60 at 75e6b70, 0 now. New W4-2. |
| W-C | Closed | `probes/rename-clip.mts`: `Rename: …a sociedad Ejemplo SL 2026▏` at 40 columns; `Rename: …ANTE LEGAL EMPRESA EJEMPLO▏` in Certificates; the position is dropped first (`Rename: Checkout▏` at 40, with the position from 50). Probe: `renameCursorLost` 9,266 → 0, `renamePositionBesideCut` 3,517 → 0, `renameCutNeedless` 599 → 0, `renameWindowWrong` and `renameEndLost` 0. |
| W-D | Closed | See "Spec merge simulation". |
| W-E | Closed | `probes/v15-frame.mts` shows `❯ Represen… valid` in rename beside the 5-row busy error. V15 is killed by `certificates-frame > keeps the selected row ahead of the column header outside browse mode`. |
| S5 | Closed | V17 is killed by `library-targets-frame > drops the picker note before the question that names the recording`. |
| S7 | Closed (Library) | The new `isCut` reads the error's own rows (`library-targets-frame.test.ts:67-88`). Certificates is still loose (S-5). |
| S8 | Closed for round 4 | The round-4 TDD table uses the task / RED / GREEN / triangulate / refactor template. |

## Property oracles

All runs: seed 77, 215,000 frames per tree. Screens: Library 90k, empty Library 20k, Certificates 40k, import form
15k, new recording form 30k, replay 20k. Sizes: 40–200 × 10–40.

### Round-3 probe, unchanged (`probes/prop.mts`)

| Check | 75e6b70 (round 3) | 1e1ec95 (round 4) |
| --- | --- | --- |
| Height overflow | 23 | 0 |
| Error lost | 0 | 0 |
| Error cut (all with `…`, none with free rows) | 11,572 | 11,337 |
| Target lost (selected, rename, Browser, Profile, Certificate, Origins, Detecting, No browser) | 0 | 0 |
| Target lost: delete (this probe wants the whole label) | 0 | 3,806, all the new label cut (1,719 one-cell, 2,087 CJK); see W4-2 |
| Notice hidden while rows were free / origins not maximal / cut although the whole fits | 0 / 0 / 0 | 0 / 0 / 0 |
| Wasted rows / inversions / needless cuts / cuts without marker | 0 | 0 |
| Notice hidden (no free rows) | 4,610 | 4,610 |
| Rename cursor hidden (info) | 11,659 | 0 |
| Selected row lost outside browse (info) | 7,772 | 7,479 |
| Width overflow (S6) | 17,907 | 17,907 |

### Extended round-4 probe (`probes/prop4.mts`, `probes/prop-lib4.mts`)

What it adds:
- the 59-character CJK label and `MARIA … GARCIA (2)` in delete and rename;
- Library rename values `Checkout`, `Checkout AEAT`, a 78-character name, a CJK name and the 59-character CJK value,
  with the cursor at the end in 55% of frames, at 0 in 15%, random otherwise;
- `isListingFailed` in 40% of empty-Library frames;
- for every Library frame with a notice, `view.isNoticeDrawn` against the drawn body;
- for every 7th such frame, `render-app isNoticeDrawn` against the full `renderApp` frame.

| Check | 75e6b70 | 1e1ec95 |
| --- | --- | --- |
| Height overflow | 60 | 0 |
| Error lost / target lost / waste / inversion / needless cut | 0 | 0 |
| Rename cursor lost / window not a faithful slice / end lost with cursor at end | 9,266 / – / – | 0 / 0 / 0 |
| Position kept beside a cut value / value cut although it fits the row | 3,517 / 599 | 0 / 0 |
| Failed listing still says "No recordings yet." or shows its hint | 7,430 | 0 |
| Notice probe disagrees with the drawn body (view / full frame) | n/a | 0 / 0 (checker validated: mutant A4 gives 806 / 100 in 43,000 frames) |
| Delete label cut although the whole question fits (one-cell / wide) | 0 | 1,511 / 1,266 (W4-2) |
| Character before the cursor hidden (info, S-1) | – | 1,689 |
| Notice hidden (no free rows) | 4,556 | 4,267 |
| Width overflow (S6) | 18,171 | 16,580 |

With colour on there are no extra violations. The colour run's `renameCursorLost` and `targetLost:origins` counts come
from the checker: it looks for the plain cursor glyph.

`info:listingFailedBlank` (113) is a synthetic state: a failed listing with the error cleared. No key in an empty
Library clears that error. Esc leaves the Library, and rename and delete need entries.

## Mutation results (unit tui + run-tui-app + integration tui, 970 tests)

The mutation copy was restored byte-identical (`diff -r` is clean).

| Mutant | Result |
| --- | --- |
| V15 Certificates `SELECTED_RANK = 1` (W-E) | killed (1) |
| V17 `PICKER_NOTE_RANK = 9` (S5) | killed (1) |
| A1 dismissal ignores the drawn flag | killed (2) |
| A2 session never marks drawn; A3 marks without the probe | killed (2; 1) |
| A4 `drawnTags` ignores dropped blocks | killed (2) |
| A5 a new notice keeps the drawn flag | killed (2) |
| A6 probe fits one row less than the renderer | **survived** (S-2) |
| A7 composition probe `() => false`; A8 `() => true` | **survived** (S-2) |
| B1 empty body ignores `isListingFailed`; B2 load keeps the flag; B3 load failure as a plain error | killed (1 each) |
| B4 a failed listing clears the entries | **survived** (S-3) |
| C1 delete label not cut; C2 one cell wider; C3 halved | killed (6; 4; 1) |
| D1 no cursor cell; D2 no marker cell; D3 cursor ignored; D4 position beside a cut; D5 start kept; D6 no leading `…`; D7 no leading `…` left of the cursor; D8 widths as 1 | killed (4; 4; 1; 9; 5; 3; 1; 1) |
| D9 no gap between the cursor and the position | survived (cosmetic, S-6) |

## Spec merge simulation (`probes/merge-spec.py`, output in `merge/`)

- MODIFIED headers match main exactly:
  - tui: `Replay result shows the run folder`, `Certificate request notice after recording`,
    `Real vault errors fit the minimum size`, `Self-refresh and live timeline`, `Import certificate flow` and
    `Certificate picker`;
  - certificate-vault: `Typed import failures`.
- No main scenario is dropped: 4→4, 7→8, 3→3, 3→3, 16→16, 5→5 and 6→6.
- ADDED: none of the 8 headers exists in main.
- Merged tui spec: 33 requirements and 150 scenarios. Merged certificate-vault spec: 15 requirements and 58 scenarios.
- The new MODIFIED blocks change only the contradicting sentences:
  - Resize: "selection visible in browse mode (outside browse mode …)";
  - Import: "stays whole … whenever the body has room; … cut …"; the scenario adds "and fits the body";
  - Picker: "the whole error when it fits, otherwise cut …"; the scenario adds "that fits the body".
- After the merge, no "MUST stay fully visible" and no unqualified "whole error" is left.
- The notice rules agree with each other (delta tui:31, :63-66, :282).
- "Real vault errors fit the minimum size" (always whole) and the ADDED cut rule never conflict in practice: no vault
  error (key-missing, legacy, file-denied) is cut on either form at 10 or 11 rows in 45,000 probe form frames.
- What remains is code against spec: W4-1 (notice lost on leaving) and W4-2 (cut with free rows). There is no
  spec-against-spec contradiction.
- Note: main "Library certificate action" says the picker "MUST … flag the stale assignment". The new ADDED scenario
  "Picker note against the question" lets that note give way beside a twelve-sentence error. When `c` is pressed
  there is no error, so the two do not collide. Consider qualifying the stale flag "while it fits".

## Spec compliance matrix (80 scenarios: tui 74 + certificate-vault 6)

The 50 round-3 scenarios keep their round-3 mapping. Their covering tests all passed in this run, except
certificate-vault and composition files, which are byte-identical to 75e6b70 and carry the round-2 and round-3 runtime
evidence. New or changed rows:

| Requirement | Scenario | Test (passed) | Result |
| --- | --- | --- | --- |
| Certificate request notice (MOD) | One origin / Several origins / No requests / Browser closed / Save failure | recording-flow; certificate-request-notice (unit + integration); library-notice | COMPLIANT |
| | Covered origins not listed | composition/recording-certificate (unchanged; round-2 run) | COMPLIANT |
| | Dismiss (a frame has drawn it) | tui-controller-notice > clears the notice on a key and still performs the key; integration > shows the notice after stop, then the next key clears it | COMPLIANT |
| | Notice not drawn yet | integration > keeps a notice that was never drawn until a frame shows it; tui-controller-notice > keeps a notice that no frame has drawn, whatever the key | **PARTIAL** (W4-1: Esc, n, Enter and t lose it) |
| Self-refresh and live timeline (MOD) | Live recording | tui-session > creates a recording and shows streamed events within one refresh interval | COMPLIANT |
| | Replay highlight | tui-session > highlights the replaying step and shows its drift | COMPLIANT |
| | Resize | tui-session > refits the layout when the terminal is resized; library-targets-frame > keeps the row that {mode} acts on ahead of the column header | COMPLIANT |
| Import certificate flow (MOD) | Masked password | certificates-screen > step 1 shows the path and a masked password, never the value | COMPLIANT |
| | Wrong password inline | tui-controller-certificates > shows a failure inline, clears the password and stays on step 1 | COMPLIANT |
| | Duplicate in step 1 | … > names the existing label for a duplicate and never asks for a label | COMPLIANT |
| | Suggested label prefilled | … > shows the suggested label prefilled and editable, with no password; certificates-screen > step 2 hides an identifier | COMPLIANT |
| | Edited label saved / Success selects the new entry | … > saves the edited label and selects the new entry in the list | COMPLIANT |
| | Label collision keeps step 1 | … > keeps step 2 and the token on an invalid or used label | COMPLIANT |
| | Password cleared after step 1 | … > inspects the typed path and password, then clears the password | COMPLIANT |
| | Dragged path | certificate-vault/typed-path.test.ts (unchanged since 75e6b70; carried) | COMPLIANT |
| | Keystore unavailable | … > shows the no usable OS keystore failure inline and stores nothing | COMPLIANT |
| | Other typed failures | … > key missing / vault unreadable inline; certificate-messages > gives eleven distinct import messages (unchanged; carried) | COMPLIANT |
| | Cancel in step 1 / Cancel in step 2 | … > cancels with Esc: nothing stored, no password; … > discards the pending import on Esc | COMPLIANT |
| | Esc clears the error | reduce-certificates > clears the error when import-source is cancelled; reduce-certificate-assign > clears the error when the picker is cancelled | COMPLIANT |
| | Error visible on a short terminal / Wrapped error visible at 40x10 | minimum-size-forms > shows a wrapped password error, shows the recovery instruction of a long vault error; certificates-screen > wraps a long inline error whole | COMPLIANT |
| Certificate picker (MOD) | Tab with no certificate | reduce-certificate-assign > keeps focus on the certificate while "No certificate" is chosen | COMPLIANT |
| | Late load keeps the choice | new-recording-certificate > keeps the chosen certificate when a late list arrives | COMPLIANT |
| | Expiring certificate at 50 columns | narrow-layouts > keeps the start of an expiring label at width 46 | COMPLIANT |
| | New recording error at the minimum size | minimum-size-forms > shows the origins error with a certificate and the origins field | COMPLIANT |
| | Longest certificate error at the minimum size | minimum-size-forms > shows the whole certificate DEBUG refusal and the focused field | COMPLIANT |
| A long certificate notice keeps the library visible | Failed listing is not an empty library | library-listing-failed > does not say the library is empty when the listing failed (+ flow and reducer cases) | COMPLIANT |
| Certificates list fits the frame | Double-width label in the delete question | certificates-frame > cuts the label with a marker and keeps [y/N] at 40x10/41x10 with and without an error (5); keeps a double-width label whole when it fits | COMPLIANT (W4-2 for labels with free rows) |
| | Selected row outlives the header outside browse mode | certificates-frame > keeps the selected row ahead of the column header outside browse mode | COMPLIANT |
| Every fitted body keeps the target | Picker note against the question | library-targets-frame > drops the picker note before the question that names the recording | COMPLIANT |
| | Rename field keeps its end and cursor | library-targets-frame > keeps the end and the cursor … at 40x10, of a long rename value, on a wide terminal; certificates-frame > keeps the end and the cursor of the rename field at 40x10; rename-row (6) | COMPLIANT |
| | Seeded frames (double-width added) | layout-invariants (7 tests, seed 20,261,205) | COMPLIANT (Library has no double-width rename value, S-4) |

Totals:
- 79 of 80 scenarios are compliant and 1 is partial (W4-1).
- 13 of 15 requirement bodies are fully met. The exceptions:
  - "Certificate request notice after recording": "stays until one does" (W4-1);
  - "Every fitted body keeps the target of the next key": "Nothing dropped that fits" (W4-2).

## Coherence (design.md, round 4)

| Decision | Followed? | Notes |
| --- | --- | --- |
| The render layer answers "drawn", using a `tag` on blocks; composition injects the probe next to `renderFrame`; the session dispatches `library-notice-drawn` after the draw; the controller closes only when the flag is set; a new or cleared notice resets it | Yes | `application` never imports `render` (the `NoticeProbe` type lives in `tui-session.ts`). The probe agrees with the renderer in every probe frame. The wiring is unpinned (S-2). |
| A failed listing sets the error and `isListingFailed`; `library-loaded` clears it; the empty body omits the message and hint; the fields are optional | Yes | "Keeps the entries" is not pinned (S-3). |
| The Certificates delete label is cut by display width (`clip`), as in the Library | Yes, literally | It cuts even with free rows (W4-2). The Library delete line is a one-row design; the Certificates question wraps. |
| One shared rename row: the position gives way first, then a leading `…` cut; the cursor is the last cell | Yes | The cursor-left window starts at the cursor (S-1). |

## TDD compliance (RED replay of round 4, `red-replay.sh`, logs in `red/`)

| Commit | RED on parent | Matches apply-progress | GREEN at head |
| --- | --- | --- | --- |
| a442f54 | 3 of 6 fail (`handler is not a function` for the new action, `No recordings yet.` shown, no `isListingFailed`) | Yes ("3 of 6") | pass |
| 5071b82 | Unit: 15 of 16 fail (`drawnTags` / `isNoticeDrawn` not a function, missing action). Integration: 14 fail (`createNoticeProbe is not a function`) | Yes ("15 fail") | pass |
| 085da21 | 6 of 21 fail (5 `[y/N]` missing with the CJK label; property: 48 frames lose `Delete "`) | Yes (5 + property) | pass |
| 55f0a9d | 6 tests and 1 file fail (`rename-row.ts` missing, 4 frame cases, property ×2: 66 and 59 frames "rename end or cursor lost") | Yes | pass |
| 800ca7d | Passes on the parent (pins) | Yes ("pins pass"); backed by V15 and V17 killed | pass |

| Check | Result |
| --- | --- |
| TDD evidence reported | Yes (`apply-progress.md:194-206`) |
| Every task has tests | 5 of 5 code tasks (task 34 is docs) |
| RED confirmed | 5 of 5 by replay |
| GREEN confirmed | 956 + 14 pass |
| Triangulation | Adequate: two widths with and without an error, a short CJK label kept whole; cursor far from the end and double-width characters; the empty Library and an unrelated error |
| Safety net | Modified files were covered by existing tests that still pass |

**Assertion quality**: all assertions verify real behaviour. There are no tautologies, no ghost loops and no
CSS-class assertions. Empty-result checks (`drawnTags(..., 2)` → `[]`, `isListingFailed ?? false`) each have a
non-empty companion. One minor point: `tui-controller-notice > lets Escape leave the library while closing the notice`
only asserts the screen kind.

**Test layers**:
- Unit: 956 tests in 69 files (tests/unit/tui plus run-tui-app).
- Integration: 14 tests in 2 files (session over a fake terminal).
- E2E: none in scope.

**Changed-file coverage**: skipped. `pnpm test:coverage` is deferred to CI.

**Quality metrics**:
- Scoped ESLint (`--max-warnings 0`) on the 27 changed files: exit 0.
- Type checker: not run (CI).

## AGENTS.md, docs and commits

- Sizes: source files are at most 288 lines (`tui-controller.ts`); test files at most 529 (`layout-invariants.test.ts`).
- ESLint covers functions of at most 40 lines, complexity, nesting, parameters, naming and test layout.
- Booleans read as questions (`isPending`, `isUnknown`, `isBeside`, `isNoticeDrawn`, `isListingFailed`,
  `isTooSmall`).
- No `console`, `.only`, `test(` or `headless: false` was added.
- Layering:
  - application imports no render or adapter code;
  - the composition root wires `createNoticeProbe`;
  - `render` imports only domain code and its own modules.
- README.md is stale (W4-3).
- The 7 round-4 commits are Conventional Commits by JuanjoGonDev, with no AI attribution and no `Co-Authored-By`
  (0 matches in the range).

## Probes and artifacts

Everything is under `/private/tmp/claude-501/s/800133669248/scratchpad/vr4tui4/`:
- `src/`: the export of 1e1ec95.
- `probe/head-tree/`: the instrumented copy (`fitBody` sink). `probe/a4-tree/` is the checker-validation mutant.
- `mut/`: the mutation clone, restored.
- `probes/`:
  - the round-3 probes, copied;
  - `prop4.mts` and `prop-lib4.mts`;
  - `notice-session.mts`, `rename-keys.mts`, `delete-dup.mts`, `stale-note.mts` and `merge-spec.py`.
- Results:
  - `prop-r3probe-head.*`, `prop4-head.*`, `prop4-r3.*`, `prop4-head-color.*` and `prop4-a4.json`;
  - `notice-session.out` and `rename-keys.out`;
  - `mutations4.log` (from `mutate4.sh`) and `red-replay.log` with `red/` (from `red-replay.sh`);
  - `unit-head.log`, `unit-head-verbose.log`, `integ-head.log` and `eslint-changed.log`;
  - `merge/tui-merged.md` and `merge/certificate-vault-merged.md`.

Nothing was added to any repository.

## Post-verify state

Added at archive time. The findings above describe the state at verification time.

- Fixed afterwards: round 5 (tasks 35-40) closed W4-1, W4-2, W4-3 and S-1 to S-7. The verifier's probes proved the fixes; the counts are in `apply-progress.md` (Round 5: 215,000 frames at seed 77, height overflow, error lost, target lost, wasted rows, inversions, needless cuts and cuts without a marker all 0; delete label cut although the whole question fits 0, was 2,777; character before the cursor hidden 0, was 1,689; failed listing saying "No recordings yet." 0). Round 5 was not re-verified by an independent verifier.
- Open follow-ups (round-3 suggestions):
  - S1: an origin is cut to a scheme stub at 41x10.
  - S2: the Library delete name is not monotonic.
  - S3: the new recording form hides unfocused fields that Enter still saves.
  - S4: the forms are not in the seeded property test.
  - S6: wide picker lines.
  - S8: remaining round-3 suggestion (the round-4 TDD table already follows the template).
