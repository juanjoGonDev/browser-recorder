# Apply progress: replay-run-log

Mode: Strict TDD. Store: hybrid. Single PR #22, one commit per phase.

## Notes and reconciliations

- 1.1: `script-prelude.ts` was 299 lines (limit 300), as the design says. The scroll runtime move (1.4) brought it to 195.
- 1.3: `reduceUrl` returns an empty string for text that is not a URL (the design is silent); safest, and the prelude must match.
- Goldens embed the prelude text, so 1.4 regenerated all five goldens; their behavior did not change.
- Flaky, pre-existing: `draws the same human delays twice for the same seed` can fail in a loaded parallel run and passes alone.

## Phase 2 notes (child detection)

- Open question 1 settled by `tests/integration/script-generation/evidence-capture.test.ts`: `DOM.getOuterHTML` on the document node includes the doctype (`<!DOCTYPE html>`), so no fallback to the `<html>` element is needed.
- Open question 2 settled by the same file: in headless Chromium a background tab is captured by `Page.captureScreenshot` (valid PNG for both tabs), so no HTML-only fallback is needed. The 3 s bound per call stays for hung pages (unit-tested).
- Design gap found and fixed (popups): a popup's first document is issued before its frame exists, so `request.frame()` throws ("Frame for this navigation request is not available"). The detector now attributes such a document to the next page announced (`tabs.nextTab`, 1 s wait) and ignores it when no page appears. Verified against real Chromium (`block-detection.test.ts`, popup scenario). `::request` for such a document is skipped (no frame); the `::nav`/`::block` markers cover it.
- New files beyond the design list, each one reason to change: `url-prelude.ts` (child `reduceUrl`), `tabs-prelude.ts` (tab numbers shared by markers and evidence names, popup attribution), `request-prelude.ts` (`::request` marker, task 2.7). `createDeferred` moved to `failure-prelude.ts`; `createSleeper` there lets a failure cancel pending offset timers so a failed run ends at once.
- `reduceUrl` in the child was done (2.4) before `block-prelude.ts` (2.3) because the detector needs it.
- Event handlers of the request log and the detector are wrapped so that recording never breaks a replay.
- Tests that pin the generated catch line were updated to `await rt.fail(error)`; goldens regenerated.
- `src/shared/domain/reduce-url.ts` is an orphan for `deps:check` until phase 3 imports it (run-markers).
- Cancelled run adds no evidence: unit-tested through `isOver` (failure-prelude) and the runtime `fail after done` test; the abort path sets the same flag.

## TDD Cycle Evidence

| Task | Test file | Layer | Safety net | RED | GREEN | TRIANGULATE | REFACTOR |
|------|-----------|-------|------------|-----|-------|-------------|----------|
| 1.1 | n/a (measurement) | n/a | n/a | n/a | n/a | n/a | n/a |
| 1.2 | `tests/unit/shared/describe-step.test.ts` | Unit | 139/139 | single-char press failed (char leaked) | 141 pass | `Enter`, `ArrowDown` keep names | moved, imports fixed |
| 1.3 | `tests/unit/shared/reduce-url.test.ts` + `tests/support/url-reduction-cases.ts` | Unit | N/A (new) | module missing | 10 pass | 9 table cases + secrets test | clean |
| 1.4 | `tests/unit/script-generation/scroll-prelude.test.ts`, `script-prelude.test.ts`, `scroll-runtime.test.ts` (real headless) | Unit + Integration | 312/313 (1 flaky, passes alone) | `createScrolling` undefined | 315 pass, goldens regenerated | page-side failure still detaches; scroll then hover | code moved verbatim |

## Work Unit Evidence

| Unit | Focused command | Runtime harness | Rollback |
|------|-----------------|-----------------|----------|
| P1 | `pnpm vitest run tests/unit/shared tests/unit/script-generation tests/integration/script-generation` all green | `scroll-runtime.test.ts` headless Patchright, green | revert the phase 1 commit |
| 2.1 | `tests/unit/script-generation/block-signatures.test.ts` | Unit | N/A (new) | module missing | 10 pass | 4 vendors, 522 page, "rejected" page, no-ID, 70-digit ID, upper case | clean |
| 2.2 | `tests/support/{block-site,block-pages,load-block-prelude}.ts` | support | n/a | n/a | exercised by 2.3 and 2.9 | n/a | n/a |
| 2.3 | `tests/unit/script-generation/block-prelude.test.ts` | Unit | N/A (new) | `createBlockDetection` undefined | 15 pass | iframe/subresource, 404, redirects, body gates, 64 KiB, timeout, popup, idle | `inspect` split |
| 2.4 | `tests/unit/script-generation/url-prelude.test.ts` | Unit | N/A (new) | module missing | 10 pass | the shared 9-case table | clean |
| 2.5 | `tests/unit/script-generation/failure-prelude.test.ts` | Unit | N/A (new) | stubbed module: `fail` not a function (8 failed) | 10 pass | first wins, order, no-op after done, capture throws, timers, no step | clean |
| 2.6 | `tests/unit/script-generation/evidence-prelude.test.ts`, `tabs-prelude.test.ts` | Unit | N/A (new) | module missing | 10 + 4 pass | truncation exact/over, wx, 8 tabs, closed page, hung call, 6 bad dirs | clean |
| 2.7 | `tests/unit/script-generation/request-prelude.test.ts` | Unit | N/A (new) | module missing | 7 pass | 399/400, failed, hostile text, tab per page, no frame, unreadable | handlers wrapped |
| 2.8 | `tests/unit/script-generation/script-prelude-failure.test.ts`, `generate-script.test.ts`, `settle-prelude.test.ts` | Unit | 343/343 | 8 failed/timed out | 348 pass, goldens regenerated | block wakes at/navigation/nextPage/filesSet/settle | timers cancelled on failure |
| 2.9 | `tests/integration/script-generation/{evidence-capture,block-detection}.test.ts` | Integration (real headless Patchright) | N/A (new) | popup scenario failed (frame unavailable) | 14 pass | F5 200/403/429/POST/wait-for-url/popup/no env var/pass-through pages | popup attribution added |

## Work Unit Evidence (P2)

| Unit | Focused command | Runtime harness | Rollback |
|------|-----------------|-----------------|----------|
| P2 | `pnpm vitest run tests/unit/script-generation tests/integration/script-generation` 407 passed | headless Patchright against the loopback `block-site`: F5 200, 403, 429, POST, wait-for-url, popup, no env var | revert the phase 2 commit |
