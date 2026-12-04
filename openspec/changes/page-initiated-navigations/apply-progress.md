# Apply progress: page-initiated-navigations

Mode: Strict TDD. Delivery: single PR (#22), commit group per phase. All 9 phases, 47 of 47 tasks done.

## Commits

| Phase | Commit | Subject |
|-------|--------|---------|
| plan | 1e846be | docs: plan page-initiated navigation capture |
| P1 | 5fa60b3 | refactor: carry a page-initiated flag on navigation signals |
| P2 | 3865527 | feat: classify page-initiated navigations by initiator |
| P3 | 6c76531 | feat: pass the page-initiated flag through the session timeline |
| P4 | d7e9145 | feat: detect page-initiated navigations in the tracker |
| P5 | eb80f4c | feat: merge wait-for-url steps only within one origin |
| P6 | 9805364 | test: cover page-initiated navigations in a headless browser |
| P7 | 07682b0 | docs: describe page-initiated navigation capture |
| P8-P9 | see git log | docs: reconcile page-initiated specs with the design |

## Spike (P0)

Headless Patchright probe against a local server: `location.assign`, `form.submit()` and
`location.reload()` started with `page.evaluate` all emit `Page.frameRequestedNavigation`
(`disposition: currentTab`) followed by a main-frame `Page.frameStartedNavigating` carrying the same
URL (`navigationType` `differentDocument`, or `reload` for the self-reload). `page.goto` and
`page.reload` emit no request. Decision (0.2): Phase 6 triggers the navigations with
`page.evaluate` after setting the fake clock. Gotcha: Patchright evaluates in an isolated world,
so page-defined `window` helpers are not reachable; the callbacks are self-contained.

## TDD cycle evidence

| Task | Test file | Layer | RED | GREEN | Triangulate | Refactor |
|------|-----------|-------|-----|-------|-------------|----------|
| 1.1-1.3 | tests/support/session-signals.ts, whole suite | Type + suite | typecheck failed on the missing field | typecheck + 3409 tests green | N/A (type-only) | history reporter extracted (lint 40 lines) |
| 2.1-2.4 | tests/unit/recording-capture/classify-navigation.test.ts | Unit | 8 failed (flag ignored) | 39 passed | 2 URLs/delays, reload and same URL, action before and after load, flag on push/replace/unknown/back_forward, flag off | `hasActedSince` shared with `isRedirect` |
| 3.1-3.2 | tests/unit/recording-capture/session-timeline.test.ts | Unit | wiring existed from P1, so characterization; mutation checks (flag hard-coded false, window not updated) fail 3 and 2 tests | 22 passed | flagged vs unflagged, dropped push then reload vs plain reload | none needed |
| 4.1-4.8 | tests/unit/recording-capture/navigation-tracker.test.ts | Adapter (FakeCdp) | 5 failed | 15 passed | 2 URLs, 302 commit, no request, 3 dispositions, child frame both ways, mismatch, cancelled, consumed once | `reportAnnounced`, `createPairing` |
| 5.1-5.3 | tests/unit/recording-capture/coalesce-events.test.ts | Unit | 7 failed | 33 passed | port, 3-origin chain, return to earlier origin, mixed run, relative/invalid/opaque, other page | `originOf`, `isSameOriginWait` |
| 5.4 | tests/unit/script-library/derive-certificate-origins.test.ts | Unit | expected green (derivation unchanged) | passed | non-https hop ignored, repeated origin once | none |
| 3.3 (moved) | tests/unit/recording-capture/session-timeline.test.ts | Unit | chain test failed before the P5 change (merged into one) | passed after P5 | n/a | none |
| 6.1-6.3 | tests/integration/recording-capture/page-initiated-navigation.test.ts | Integration | 3 failed when the pairing was forced false | 7 passed | six scenarios | none |
| 7.1 | tests/unit/repository/navigation-docs.test.ts | Unit | 4 failed | 4 passed (364 repository tests) | 4 phrases | none |

## Work unit evidence

| Unit | Focused command | Runtime harness | Rollback boundary |
|------|-----------------|-----------------|-------------------|
| P1 | `pnpm typecheck && pnpm exec vitest run tests/unit/recording-capture` 406 passed | suite 3409 passed | port type, test support |
| P2 | classify-navigation.test.ts 39 passed | N/A pure domain | `classify-navigation.ts` |
| P3 | session-timeline.test.ts 22 passed | N/A pure application | none (tests only) |
| P4 | navigation-tracker.test.ts 15 passed | P6 headless run | `navigation-tracker.ts` |
| P5 | coalesce-events + derive-certificate-origins + session-timeline 452 passed | P6 headless run | `coalesce-events.ts` |
| P6 | page-initiated-navigation.test.ts 7 passed, headless | real Chromium, local server | tests, fixture |
| P7 | tests/unit/repository 364 passed | N/A docs | README, docs test |

## Deviations and reconciliation

- Task 3.3 (owner chain in the timeline): coalescing merged all consecutive waits until P5, so
  the three-wait assertion could not hold in P3. The test lives in the P5 commit, where it fails
  before the coalescing change and passes after it.
- Task 4.9 (history reporter extraction) moved into P1: adding `isPageInitiated` pushed
  `trackNavigation` over the 40-line lint limit, so the extraction was needed to commit P1.
- Task 6.3 (skip unless headless Chromium is available): no other integration file skips for a
  missing Chromium (they all assume it), so this one follows suit and asserts
  `BROWSER_RECORDER_HEADLESS=1` instead.
- Design wins over the delta specs: P8 reworded "one merged wait-for-url step" and "not one
  step per hop" to "one wait per consecutive same-origin run", the Coalescing requirement to
  "same page and origin", and the script-library requirement text accordingly. Both design Open
  Questions are ticked.
- Design file list: the tracker also gained `createPairing` and `createHistoryReporter`; no
  other signature changed. The README gained a paragraph plus a replay sentence.

## Final gate (P9)

- `pnpm quality` exit 0 (typecheck, lint:strict, format:check, deadcode, deps:check, test):
  310 files passed, 2 skipped; 3461 tests passed, 7 skipped.
- `pnpm test:coverage` exit 0: 3461 passed, 7 skipped; all files 98.17 percent statements,
  94.86 branches, 98.21 functions, 98.95 lines.
- `pnpm build` ok. `package.json` version still 0.3.0. Nothing under `recordings/` staged. No
  flaky test seen. Tests ran headless.
