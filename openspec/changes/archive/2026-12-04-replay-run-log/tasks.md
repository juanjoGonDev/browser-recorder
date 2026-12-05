# Tasks: Replay run log and site-block detection

Order: applied after `bundled-chromium-default` and the `page-initiated-navigations` remediation (scroll/hover no longer re-arm the navigation log); before `human-input-simulation`. Design wins on frozen names; spec is fixed in phase 9.

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | 4500-6000 (about 60% tests) |
| 400-line budget risk | High, accepted: AGENTS.md sets no review budget |
| Chained PRs recommended | No |
| Suggested split | Single PR #22, one commit per phase |
| Delivery strategy | single-pr |
| Chain strategy | size-exception |

Decision needed before apply: No
Chained PRs recommended: No
Chain strategy: size-exception
400-line budget risk: High

### Suggested Work Units

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| P1 | Shared kernel and prelude split | PR #22 | `pnpm vitest run tests/unit/shared tests/unit/script-generation` | N/A: pure refactor, goldens | Revert commit |
| P2 | Child detection, evidence, abort | PR #22 | `pnpm vitest run tests/unit/script-generation tests/integration/script-generation` | headless Patchright vs `block-site` | Revert commit |
| P3 | Parent protocol and folds | PR #22 | `pnpm vitest run tests/unit/replay` | N/A: pure parsing | Revert commit |
| P4 | `replay-run-log` feature | PR #22 | `pnpm vitest run tests/unit/replay-run-log tests/integration/replay-run-log` | temp dir store | Revert commit |
| P5 | Composition, library, CLI, TUI | PR #22 | `pnpm vitest run tests/integration/composition tests/unit/cli tests/unit/tui` | wiring test | Revert commit |
| P6 | E2E, docs, reconciliation, gate | PR #22 | `pnpm vitest run tests/e2e/cli-replay-run-log.test.ts` | `node dist/main.js replay` | Revert commit |

Rule for every task: RED test first (watch it fail), GREEN minimum, then a triangulation case; headless only (no window); lint limits (40-line functions, 300-line files, complexity 10, depth 3, 3 params); no new runtime dependency.

## Phase 1: Foundation (commit: `refactor: share describe-step and url reduction, split script prelude`)

- [x] 1.1 Re-read `src/script-generation/domain/script-prelude.ts` line count after the earlier changes; record the real budget and adjust 1.4 if it differs from 299.
- [x] 1.2 Move `src/cli/domain/describe-step.ts` to `src/shared/domain/`; fix imports; move its test to `tests/unit/shared/describe-step.test.ts`. RED: single-char `press` renders kind and target without the char; triangulate `Enter` keeps its name.
- [x] 1.3 `src/shared/domain/reduce-url.ts` + `tests/support/url-reduction-cases.ts` (shared case table). RED: query, fragment, credentials stripped; triangulate `about:` kept, `data:`/`blob:` to protocol only.
- [x] 1.4 Move scroll runtime to `scroll-prelude.ts` (`createScrolling`); goldens unchanged. RED: existing prelude tests still pass via loaded prelude; triangulate scroll-then-hover.

## Phase 2: Child detection (commit: `feat: detect site blocks and capture evidence in generated scripts`)

- [x] 2.1 `block-signatures.ts` rows F5, Cloudflare, Akamai, Imperva (`tests/unit/script-generation/block-signatures.test.ts`). RED: each id extracted; Cloudflare 522 page is not a block; triangulate a page mentioning "rejected".
- [x] 2.2 `tests/support/{block-site,load-block-prelude}.ts` loopback server (F5 200, 403, 429, POST to F5, vendor bodies, MutationObserver page).
- [x] 2.3 `block-prelude.ts`: main-frame document gate, skip 3xx, content-type/length gates, 3 s body race, 64 KiB scan, `::nav`/`::block` JSON, ID charset and length validation. RED: F5 200 and 403 (vendor unknown); triangulate iframe/subresource 403 ignored, 404 page passes.
- [x] 2.4 `reduce-url` in the prelude from the shared table. RED: runs the 1.3 cases against the prelude.
- [x] 2.5 `failure-prelude.ts`: `rt.fail` memoized, `::block` before `::error`, shared `failure` deferred, no-op after `done()`/abort. RED: first failure wins; waits reject at once; triangulate cancelled run adds no evidence.
- [x] 2.6 `evidence-prelude.ts`: CDP only (`Page.captureScreenshot`, `DOM.getDocument`, `DOM.getOuterHTML`), detach in `finally`, `wx`, `page-<tab>` names, run-dir validation, 8 tabs, 3 s per call, 2 MiB HTML cap. RED: only those three methods; bad or missing env var writes nothing; triangulate truncation flag.
- [x] 2.7 `::request` marker for `requestfailed` and status >= 400. RED: 404 listed, 200 not.
- [x] 2.8 Wire `createRuntime(context, { close })`, `await rt.fail(error)` and `at`/`waitForNavigation`/`settle`/`nextPage`/`filesSet` racing `failure` in `script-prelude.ts`, `generate-script.ts`; update goldens; each file within 300 lines.
- [x] 2.9 `tests/integration/script-generation/evidence-capture.test.ts` and `block-detection.test.ts`, real headless Patchright with `traceSessions`: no `Runtime.*`/`Console.*`, no page mutation, doctype present, `::error` within 2 s, files only in run dir, no env var gives exit 1 and nothing written.

## Phase 3: Parent protocol (commit: `feat: parse run markers into replay progress`)

- [x] 3.1 `replay/domain/run-markers.ts`; edit `parse-progress-line.ts`. RED: valid markers decode; invalid JSON, URL over 2048, bad evidence name become `log`.
- [x] 3.2 `run-observations.ts`; edit `replay-progress.ts`. RED: first-wins `block` and `errorMessage`; caps 200 navigations, 100 requests, dropped counts; triangulate at cap plus one.
- [x] 3.3 `replay-runner.ts`: `runDirectory` becomes `BROWSER_RECORDER_RUN_DIR` after `launchEnv`, empty when absent. RED: always set, shell value never inherited.

## Phase 4: Run log feature (commit: `feat: add replay-run-log feature`)

- [x] 4.1 `domain/run-folder-name.ts`: UTC name, `-2`..`-9`, retention keeps newest 10. RED: 11 become 10; unknown entries untouched.
- [x] 4.2 `domain/redact-values.ts`: fill/prompt values of 4+ chars become `[redacted]`; triangulate 3-char value kept.
- [x] 4.3 `domain/{run-log,build-run-log}.ts`: v1 schema, step statuses, outcome, press-char omission through `describeStep`.
- [x] 4.4 `application/ports/run-log-store.ts`, `run-log-service.ts` (`reserveRun`, `recordRun`). RED: write failure becomes a warning; prune after write.
- [x] 4.5 `adapters/node-run-log-store.ts` + integration test: non-recursive mkdir, collision, atomic write, vanished recording not recreated.

## Phase 5: Wiring and UI (commit: `feat: wire run log into replay, CLI and TUI`)

- [x] 5.1 Library: `runsPath(slug)` in port, adapter, `library-service.ts`; test that move/remove carry `runs/`.
- [x] 5.2 `composition/run-log-wiring.ts`; edit `launch-replay`, `create-production-services`, `create-replay-command-services`, `create-app-services`, `replay-views`. RED: folder reserved right before `startReplay`; none on pre-spawn failure; final snapshot after run.json; only `running` forwarded early.
- [x] 5.3 CLI: `RunView.runDirectory`, `formatRunLog`, `run-replay-command`. RED: `Run log: <dir>` on stderr only on failure or block; silent on success.
- [x] 5.4 TUI: `ReplayView.runDirectory`, `replay-screen`, `replay-flow` show the folder on every outcome.

## Phase 6: E2E, docs, gate (commit: `docs: document run log and reconcile specs`)

- [x] 6.1 `tests/e2e/cli-replay-run-log.test.ts`: block, pass, 11 become 10, secret fill and query token absent from `runs/` and output.
- [x] 6.2 Docs: `README.md` (storage, run log, block help), `SECURITY.md` (plaintext evidence, CDP-only capture), `AGENTS.md` features list.
- [x] 6.3 Reconcile specs under `openspec/changes/replay-run-log/specs/`: CLI prints `Run log:` (design capitalisation) only on failure or block; single-char `press` omitted via shared `describeStep`; requests cap 100 (navigations 200); support IDs follow design charsets, keep the 64-character limit as decoder defence; spec outcome `blocked` becomes `failed` plus `block` field; record in apply-progress.
- [x] 6.4 Gate: `pnpm quality`, `pnpm test:coverage`, `pnpm build`; bump `package.json` only if the release policy requires it (design: none beyond 0.3.0).

## Phase 7: verify remediation (commits: `test: close replay-run-log verify gaps`, `docs: reconcile replay-run-log after verify`)

Source: `verify-report.md` (verdict FAIL: 4 CRITICAL test gaps, 9 WARNING, 7 SUGGESTION). RED for a test-gap task means the named mutant survives before and is killed by the new test.

- [x] 7.1 C1: `run-log-wiring.test.ts` cancels a running logged replay: child receives `abort`, `finished` is `cancelled`, `run.json` says `cancelled`, no `page-*` file. Kills P31 and P32.
- [x] 7.2 C2: `tests/integration/script-library/library-runs-folder.test.ts`: listing ignores `runs/` (folders or a stray file), the library never creates `runs/`, change browser and assign/unassign keep the run folders byte for byte.
- [x] 7.3 C3, W6, W7 (CLI): e2e compares `recording.json` and `script.mjs` byte for byte across a blocked run; the on-disk secret scan decodes UTF-8 (with a planted-secret control test); the `✖` line is asserted for an F5 block and a 429.
- [x] 7.4 C4, W3: `block-prelude.test.ts` gives each body-gate case its own rig, adds the exact 1 MiB boundary and a signature 60 KiB in. Kills M13 and M12.
- [x] 7.5 W1: retention orders by name whatever order the directory lists (pure and service level). Kills P17.
- [x] 7.6 W2: the parent reduces `::request` URLs again. Kills P02.
- [x] 7.7 W4, W5: `at` and `settle` wait for the block check of a pending body; an abort makes a late `fail` a no-op. Kills M21, M22, M26.
- [x] 7.8 W7 (TUI): a frame renders a block message (F5, unknown vendor, control characters stripped). The test showed the single-line message was cut with an ellipsis inside the support ID at 80 columns, so `replay-screen.ts` now wraps the failure line (production fix, recorded in apply-progress).
- [x] 7.9 W8, W9, S3, S6: replay spec text matches the code (empty `BROWSER_RECORDER_RUN_DIR`, visible warnings); SECURITY.md, README and the run-log spec state that only typed values of 4 or more characters are blanked from free text and why; design records the arming order; SECURITY.md says evidence capture runs no code in the page.
- [x] 7.10 S7: Engram `sdd/replay-run-log/tasks` and `apply-progress` now say 29 tasks (phases 1 to 6) plus the phase 7 tasks.
- [x] 7.11 Gate: `pnpm quality`, `pnpm test:coverage`, `pnpm build`.

## Phase 8: re-verify remediation (commits: `fix: cap the replay failure to its first line and a few rows`, `test: pin the replay step rows, bound the screenshot wait and drop a vacuous check`, `docs: close the replay-run-log re-verify findings`)

Source: `verify-report.md` (re-verify, PASS WITH WARNINGS).

- [x] 8.1 R1 (W1): the replay screen shows the first line of the failure only, URLs shortened, at most 3 rows ending with an ellipsis; frame tests at 80x24 for a 12-line call log, a 2 KB URL block, a short error and the width.
- [x] 8.2 R2 (S1): a test pins the step-row count; mutant T3 is killed.
- [x] 8.3 R3 (W3): the vacuous `page-*` assertion of the cancel test is dropped (the fake child cannot write files; M26 covers the scenario).
- [x] 8.4 R4 (docs): reasons for the three PARTIAL scenarios, the W6 row, the S4 premise, the TOCTOU note in design and SECURITY.md.
- [x] 8.5 R4 (tests): S4 describe rename; S7 bounded screenshot attempts.
- [x] 8.6 Gate: `pnpm quality`, `pnpm test:coverage`, `pnpm build`.
