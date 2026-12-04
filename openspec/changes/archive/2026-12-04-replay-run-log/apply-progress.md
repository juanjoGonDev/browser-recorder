# Apply progress: replay-run-log

Mode: Strict TDD. Store: hybrid (openspec files plus Engram `sdd/replay-run-log/apply-progress`). Single PR #22, one commit per phase, no review budget.

## Status

See the checklist in `tasks.md` (the source of truth for ticks). Commits so far: docs plan, phase 1, phase 2, phase 3, phase 4, phase 5, phase 6.

## Notes and reconciliations

### Phase 1
- 1.1: `script-prelude.ts` was 299 lines (limit 300), as the design says. The scroll runtime move (1.4) brought it to 195 before phase 2 added wiring (228 after).
- 1.3: `reduceUrl` returns an empty string for text that is not a URL (the design is silent); safest, and the prelude must match.
- Goldens embed the prelude text, so phases 1 and 2 regenerated all five goldens; behavior of existing steps did not change.
- Flaky, pre-existing: `draws the same human delays twice for the same seed` can fail in a loaded parallel run and passes alone.

### Phase 2 (child detection)
- Open question 1 settled by `tests/integration/script-generation/evidence-capture.test.ts`: `DOM.getOuterHTML` on the document node includes the doctype, so no fallback to the `<html>` element is needed.
- Open question 2 settled by the same file: in headless Chromium a background tab is captured by `Page.captureScreenshot` (valid PNG for both tabs), so no HTML-only fallback is needed. The 3 s bound per call stays for hung pages (unit-tested).
- Design gap found and fixed (popups): a popup's first document is issued before its frame exists, so `request.frame()` throws ("Frame for this navigation request is not available"). The detector attributes such a document to the next page announced (`tabs.nextTab`, 1 s wait) and ignores it when no page appears. Verified against real Chromium (`block-detection.test.ts`, popup scenario). `::request` for such a document is skipped (no frame); `::nav` and `::block` cover it.
- New files beyond the design list, each with one reason to change: `url-prelude.ts` (child `reduceUrl`), `tabs-prelude.ts` (tab numbers shared by markers and evidence names, popup attribution), `request-prelude.ts` (`::request`, task 2.7). `createDeferred` moved to `failure-prelude.ts`; `createSleeper` there lets a failure cancel pending offset timers so a failed run ends at once. Test support: `block-pages.ts`, `load-*-prelude.ts`.
- 2.4 (`reduceUrl` in the child) was done before 2.3 because the detector needs it.
- Event handlers of the request log and the detector are wrapped so recording never breaks a replay.
- Tests that pin the generated catch line now expect `await rt.fail(error)`.
- Cancelled run adds no evidence: unit-tested through `isOver` (failure-prelude) and the runtime "fail after done" test; abort sets the same flag.
- `::block` carries `vendor: null` for an unknown vendor (design interface); the human message says "vendor unknown".

### Phase 3 (parent protocol)
- First-wins `errorMessage` changes the previous last-wins fold; `errorStepIndex` was added to `ReplayProgress` so the run log can name the step of the first error.
- `ReplayProgress` now extends `RunObservations` (block, navigations, requests, evidence). Evidence entries are capped at 8 (the script captures at most 8 tabs; the parent does not trust that).
- Decoder charsets (design wins): vendor `[A-Za-z0-9 ]{1,32}`, support ID `[0-9A-Za-z.-]{1,64}`, failure text `[A-Za-z0-9_:. -]{1,64}`, method `[A-Z]{1,16}`, resource type `[a-z]{1,20}`.
- Existing exact-environment assertions (replay-runner, launch-replay, create-app-services) now include `BROWSER_RECORDER_RUN_DIR: ''`, the "always set" contract.

### Phase 4 (run-log feature)
- The feature never imports another one: `RunLogInput` is plain data and composition maps a replay's progress onto it (phase 5). `recordRun` takes `FinishedRun` (the input without `startedAt` and `durationMs`); the service adds both from the folder's reservation instant and its clock.
- `reserveRun` returns `null` instead of throwing (no runs directory, no free name, any fs error): a replay never depends on its log.
- `selectRunsToRemove(names, justWritten)` keeps the just-written run and the newest nine others, so the run stays even if the clock went backwards.
- Steps: one entry per recorded step, unstarted ones `not-run` (design interface); this refines the spec's "one entry per started step" (reconciled in 6.3).
- Free text (error first line, warnings, stderr tail, recording name, step targets) goes through `cleanLogText`: URLs reduced, typed fill/select/prompt values of 4+ characters blanked, control characters replaced.
- `collectTypedValues` also covers select-option values (the spec's privacy scenario names one).
- `RunLogStore.removeFolder` refuses names that are not run folders; every method rejects a slug or name that is not one path segment.

### Phase 5 (wiring, CLI, TUI)
- `launchReplay` reserves the folder after `planReplay`, right before the spawn, and discards it when the script was never spawned (`LiveReplay.isSpawned`). `withRunLog` forwards only `running` snapshots and writes `run.json` before `finished` resolves, so the folder is complete when the CLI or TUI shows it; a write failure adds a warning, never a failure.
- Both entry points get the folder: `toReplayView(progress, runDirectory)` and `toRunView(progress, runDirectory)`; `ReplayView.runDirectory` and `RunView.runDirectory` are `string | null`.
- CLI prints `Run log: <dir>` on stderr after a failed run only (a block is a failure); silent on success and cancellation. The TUI shows it on every finished outcome, wrapped and sanitised, never while running.
- `production-replay-server-trust` compares two runs' stderr; it now masks the run folder, which differs per run.
- `launchReplay` was split (`spawnSettings`, `replayRequest`) to stay under 40 lines.

### Phase 6 (e2e, docs, spec reconciliation)
- Specs now follow the design where they disagreed: the CLI prints `Run log: <dir>` (design capitalisation) on stderr only after a failure, a block included; the single-character `press` is recorded without the character through the shared `describeStep`; requests cap at 100 and navigations at 200; support IDs use each vendor's safe charset with the 64-character limit kept as decoder defence; a block is a `failed` run plus a `block` field, not a `blocked` outcome; `steps` has one entry per recorded step including `not-run`; evidence files are `page-<tab>.png` and `.html` in the run folder, not under `evidence/`.
- Open questions settled by tests 2.6 and 2.9: `DOM.getOuterHTML` on the document node includes the doctype; a background tab is captured headless.
- Popup gap found in 2.9: a popup's first document has no frame, so its tab is taken from the next `page` event (`tabs.nextTab`, 1 s wait).
- No version bump: `package.json` stays at 0.3.0.

## TDD Cycle Evidence

| Task | Test file | Layer | Safety net | RED | GREEN | TRIANGULATE | REFACTOR |
|------|-----------|-------|------------|-----|-------|-------------|----------|
| 1.1 | n/a (measurement) | n/a | n/a | n/a | n/a | n/a | n/a |
| 1.2 | `tests/unit/shared/describe-step.test.ts` | Unit | 139/139 | single-char press failed (char leaked) | 141 pass | `Enter`, `ArrowDown` keep names | moved, imports fixed |
| 1.3 | `tests/unit/shared/reduce-url.test.ts` + `tests/support/url-reduction-cases.ts` | Unit | N/A (new) | module missing | 10 pass | 9 table cases + secrets test | clean |
| 1.4 | `tests/unit/script-generation/scroll-prelude.test.ts`, `script-prelude.test.ts`, `scroll-runtime.test.ts` (real headless) | Unit + Integration | 312/313 (1 flaky, passes alone) | `createScrolling` undefined | 315 pass, goldens regenerated | page-side failure still detaches; scroll then hover | code moved verbatim |
| 2.1 | `tests/unit/script-generation/block-signatures.test.ts` | Unit | N/A (new) | module missing | 10 pass | 4 vendors, 522 page, "rejected" page, no-ID, 70-digit ID, upper case | clean |
| 2.2 | `tests/support/{block-site,block-pages,load-block-prelude}.ts` | support | n/a | n/a | exercised by 2.3 and 2.9 | n/a | n/a |
| 2.3 | `tests/unit/script-generation/block-prelude.test.ts` | Unit | N/A (new) | `createBlockDetection` undefined | 15 pass | iframe/subresource, 404, redirects, body gates, 64 KiB, timeout, popup, idle | `inspect` split |
| 2.4 | `tests/unit/script-generation/url-prelude.test.ts` | Unit | N/A (new) | module missing | 10 pass | the shared 9-case table | clean |
| 2.5 | `tests/unit/script-generation/failure-prelude.test.ts` | Unit | N/A (new) | stubbed module: `fail` not a function (8 failed) | 10 pass | first wins, order, no-op after done, capture throws, timers, no step | clean |
| 2.6 | `tests/unit/script-generation/evidence-prelude.test.ts`, `tabs-prelude.test.ts` | Unit | N/A (new) | module missing | 10 + 4 pass | truncation exact/over, wx, 8 tabs, closed page, hung call, 6 bad dirs | clean |
| 2.7 | `tests/unit/script-generation/request-prelude.test.ts` | Unit | N/A (new) | module missing | 7 pass | 399/400, failed, hostile text, tab per page, no frame, unreadable | handlers wrapped |
| 2.8 | `tests/unit/script-generation/script-prelude-failure.test.ts`, `generate-script.test.ts`, `settle-prelude.test.ts` | Unit | 343/343 | 8 failed/timed out | 348 pass, goldens regenerated | block wakes at/navigation/nextPage/filesSet/settle | timers cancelled on failure |
| 2.9 | `tests/integration/script-generation/{evidence-capture,block-detection}.test.ts` | Integration (real headless Patchright) | N/A (new) | popup scenario failed (frame unavailable) | 14 pass | F5 200/403/429/POST/wait-for-url/popup/no env var/pass-through pages | popup attribution added |
| 3.1 | `tests/unit/replay/run-markers.test.ts`, `parse-progress-line.test.ts` | Unit | 34/34 | module missing | 37 pass | 4 marker kinds, 17 invalid payloads | clean |
| 3.2 | `tests/unit/replay/run-observations.test.ts`, `replay-progress.test.ts` | Unit | 34/34 | module missing, 3 failed | 118 pass | cap exact and cap+1, per-list caps, first-wins | clean |
| 3.3 | `tests/unit/replay/replay-runner.test.ts` | Unit | 33/33 | 7 failed | 121 pass, composition tests updated | empty, set, shell value ignored, launch env cannot override | clean |
| 4.1 | `tests/unit/replay-run-log/run-folder-name.test.ts` | Unit | N/A (new) | module missing | 10 pass | 11 become 10, 14 become 10, foreign entries, just-written kept when oldest, suffix sort | clean |
| 4.2 | `tests/unit/replay-run-log/redact-values.test.ts` | Unit | N/A (new) | module missing; empty fill collected `''` | 6 pass | 3 vs 4 chars, longest first, no match, empty fill/dismissed prompt | `filter` empties |
| 4.3 | `tests/unit/replay-run-log/build-run-log.test.ts` | Unit | N/A (new) | module missing | 7 pass | passed/failed/cancelled statuses, press `p` vs `Enter`, secrets and URL tokens, caps, crash without message | `cleanLogText` extracted |
| 4.4 | `tests/unit/replay-run-log/run-log-service.test.ts`, `tests/support/memory-run-log-store.ts` | Unit | N/A (new) | module missing | 11 pass | suffix, all taken, runs dir fails, folder fails, write fails (code/no code), prune order/foreign/other recording, prune failures | class split for the 40-line limit |
| 4.5 | `tests/integration/replay-run-log/node-run-log-store.test.ts` | Integration (temp dir) | N/A (new) | module missing | 8 pass | collision, atomic rewrite, vanished recording, missing recording, foreign entries, bad segments | clean |
| 5.1 | `tests/integration/script-library/file-system-recording-repository.test.ts` | Integration (temp dir) | all pass | `runsPath` missing | pass | move and remove carry `runs/` | clean |
| 5.2 | `tests/integration/composition/run-log-wiring.test.ts`, `production-services.test.ts`, `tests/unit/composition/replay-views.test.ts`, `replay-runner.test.ts` | Integration + Unit | 3170/3170 | `runDirectory` undefined, no folder reserved | pass | not spawned discards, write failure warns, null folder | `launchReplay` split |
| 5.3 | `tests/unit/cli/format-result.test.ts`, `run-replay-command.test.ts` | Unit | 120/120 | `formatRunLog` missing, no line printed | pass | failed prints, succeeded and cancelled silent, no folder silent | clean |
| 5.4 | `tests/unit/tui/timeline-replay-screens.test.ts` | Unit | all pass | no `Run log` line | pass | three finished outcomes, running and null hidden, long path wraps, height respected | `HEADER_ROWS` accounting |
| 6.1 | `tests/e2e/cli-replay-run-log.test.ts` | E2E (built CLI, temp package root, headless) | all pass | no run log existed before the change; asserts written against the real build | 4 pass | block with evidence, pass, typing secret, 11 become 10 | clean |
| 6.2 | docs | n/a | n/a | n/a | n/a | n/a | n/a |
| 6.3 | specs | n/a | n/a | n/a | n/a | n/a | n/a |

## Work Unit Evidence

| Unit | Focused command and result | Runtime harness | Rollback |
|------|----------------------------|-----------------|----------|
| P1 | `pnpm vitest run tests/unit/shared tests/unit/script-generation tests/integration/script-generation` green | `scroll-runtime.test.ts` headless Patchright | revert the phase 1 commit |
| P2 | same command, 407 passed | headless Patchright vs loopback `block-site`: F5 200, 403, 429, POST, wait-for-url, popup, no env var | revert the phase 2 commit |
| P3 | `pnpm vitest run tests/unit/replay` 121 passed | N/A: pure parsing and folding | revert the phase 3 commit |
| P4 | `pnpm vitest run tests/unit/replay-run-log tests/integration/replay-run-log` 42 passed | temp-dir store with the library's real `atomicWriteFile` | revert the phase 4 commit |
| P5 | `pnpm quality` exit 0, 3688 passed | temp-dir library plus fake spawner, real node store | revert the phase 5 commit |
| P6 | `pnpm vitest run tests/e2e/cli-replay-run-log.test.ts` 4 passed; final gate: `pnpm quality`, `pnpm test:coverage`, `pnpm build` all exit 0 | built CLI on a temp root, loopback block site | revert the phase 6 commit |

## Phase 7: verify remediation

Worktree `runlog-fix`, branch `feat/runlog-verify-fixes`, from 4f03cde. Task count: `tasks.md` held 29 tasks after phase 6 (4 + 9 + 3 + 5 + 4 + 4); the earlier "34" in the Engram records was wrong and is corrected. With phase 7 there are 40 (29 + 11).

### Mutation evidence (RED = mutant survives before, killed by the new test)

| Finding | Mutant | New test | Result |
|---------|--------|----------|--------|
| C1 | P31 `cancel` no-op; P32 `cancelled` mapped to `failed` | `run-log-wiring.test.ts` cancelled run | both killed |
| C2 | library `write` creates `runs/` / removes `runs/` | `library-runs-folder.test.ts` | both killed (2 tests each) |
| C3 | `regenerateScript` rewrites `recording.json` | e2e byte-for-byte test | killed |
| C4 | M13 1 MiB gate removed | `block-prelude.test.ts` own-rig case | killed |
| W1 | P17 `.sort()` removed | `run-folder-name.test.ts` and `run-log-service.test.ts` | killed (2) |
| W2 | P02 request URL kept raw | `run-markers.test.ts` | killed |
| W3 | M12 scan cap 1 KiB | signature at 60 KiB | killed |
| W4 | M21 `at` and M22 `settle` skip `idle()` | `script-prelude-failure.test.ts` slow body cases | both killed |
| W5 | M26 abort does not set `isFinished` | late `fail` after abort | killed |
| W6 | W6a: `run.json` step `kind` carries the raw fill value (a leak into `run.json` only) | e2e typing test now decodes UTF-8 (on-disk check, line 211) | killed; with the old latin1 decoding it survives (W6a-control), so the UTF-8 fix is what kills it |
| W6 | W6b: `describeStep` appends the fill value | same e2e test, stdout/stderr check (line 213) | killed; that check never used latin1, and `run.json` blanks a 13-character value anyway |
| W7 | wrapped failure line | `render-app.test.ts` frame at 80x24, `timeline-replay-screens.test.ts` | RED without the production change (support ID cut by an ellipsis) |

### Deviations and reconciliations

- Production change (7.8): `src/tui/render/screens/replay-screen.ts` now wraps the failure line over several rows instead of truncating it. The new frame test showed that a real block message (URL plus support ID) is cut by an ellipsis at 80 columns, hiding the support ID the TUI spec says must be shown. The row budget subtracts the extra lines.
- W8: spec text now matches the code (empty `BROWSER_RECORDER_RUN_DIR`; visible warnings on a missing folder and on a failed log write).
- W9: SECURITY.md, README and the run-log spec say typed values of 4 or more characters are blanked from free text; shorter values may appear (short values would blank ordinary words).
- S1 skipped: M07 and M35 are equivalent mutants kept as defence in depth.
- S2: a delayed-answer block route (`/slow-f5`) now makes the block land while `wait-for-url` already waits. Mutant M17 still survives in that integration test, because a failure ends the process by itself; only the unit test can kill it, and it does. The test is kept as a real-browser check of the late block.
- S3: design records the arming order.
- S4 skipped: commit labels are not rewritten (squash merge drops them, so it is cosmetic). The earlier wording called the history pushed; it was not (5c94470 is not on `origin/feat/certificate-vault`), but the skip still stands.
- S5 skipped: re-checking `lstat` at capture time is a production change outside test or doc fixes; recorded as a known, local-only window (now also in design.md, "Child files", and SECURITY.md).
- S6: SECURITY.md says "evidence capture runs no code in the page".
- S7: Engram records corrected.
- Still PARTIAL by design: TUI "No sensitive text" (the screen prints the message it is given; secret-freeness is proved upstream by the wiring and e2e tests), "Typed values in no marker" (fixed marker fields by construction), "Documented" (no docs test).

## Phase 8: re-verify remediation

Worktree `runlog-fix`, branch `feat/runlog-verify-fixes`, on top of 1ff991f. Source: the re-verify report (PASS WITH WARNINGS).

### Mutation evidence

| Finding | Mutant | Test | Result |
|---------|--------|------|--------|
| R2 / S1 | T3: one step row more reserved than needed (`closing.length` instead of `closing.length - 1`) | `timeline-replay-screens.test.ts` "reserves exactly the rows the header takes for the step rows" | survived before, killed now |
| R1 | failure cap raised from 3 to 6 rows | `replay-failure-frame.test.ts` "ends a cut message with an ellipsis" | killed |

### Deviations and decisions

- R1 (W1): `replay-screen.ts` no longer wraps the whole error. The new `src/tui/render/failure-lines.ts` takes the first non-empty line, shortens every URL longer than 40 cells to its first 39 characters plus an ellipsis, wraps to the width and keeps at most 3 rows (the last ends with an ellipsis when the message was cut). The block message is unchanged in the child script (choice and reasons in design.md, "Replay failure rows").
- The old screen test "wraps a long block message" now asserts the shortened URL, the whole vendor and support ID, the height and the width. Frame tests (`replay-failure-frame.test.ts`) use a full `renderApp` at 80x24: a 12-line Patchright call log, a 2 KB URL block, a one-row short error, an ellipsis on a cut message, and every line within the width.
- R3 (W3): the fake child cannot write files, so a `page-*` assertion after a cancel cannot fail. It was dropped; the scenario "Cancel adds no evidence" is covered by the M26 test (the child writes nothing after an abort) plus the cancelled-outcome test.
- R4 (S4): the outer describe of `library-runs-folder.test.ts` now names `src/script-library/adapters/file-system-recording-repository.ts`.
- R4 (S5): the `lstat` versus capture-time window is recorded in design.md ("Child files") and SECURITY.md.
- R4 (S7): the real-browser screenshot test now tries up to 5 times in a fresh folder. The screenshot is best effort (3 s per CDP call, failures swallowed), so under load the first attempt may produce no PNG; the old test had no wait to tune.

### Remaining PARTIAL scenarios, with reasons

- "RRL Evidence never printed": the prelude prints only the `::evidence` marker, whose fields are fixed names and a flag; `evidence-capture.test.ts` asserts the printed lines exactly. The CLI and TUI print only the folder. A combined test through a real browser that fails, captures a page with known text and scans the process output would duplicate the marker assertion at a high cost, so it is not added.
- "CLI No evidence content or typed values": the e2e test checks the query token on a blocked run with evidence and the secret on a passing run. A failed run that types a secret and captures evidence needs a second real-browser scenario; the two checks together cover both halves of the sentence.
- "TUI Pure rendering": `render-app.test.ts` proves `renderApp` is a pure function of state and size; the replay screens go through the same function, so that purity test is the evidence. The new frame tests render each state once and do not add purity evidence. No separate test is added.
