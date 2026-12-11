# Tasks: Bundled Chromium as the default browser

Strict TDD per task (RED -> GREEN -> REFACTOR). No version bump (PR #22 already sets 0.3.0).
All tasks are sequential: they touch shared test files and each step depends on the previous one.

## Review Workload Forecast

| Field | Value |
|---|---|
| Estimated changed lines | ~120 (2 source lines, ~15 README, ~100 tests, planning docs excluded) |
| 400-line budget risk | Low |
| Chained PRs recommended | No |
| Suggested split | Single PR (#22), 3 commits |
| Delivery strategy | single-pr, no review budget |
| Parallelism | None; strictly sequential |

## Commit 1: `docs: plan bundled chromium as default browser`

- [x] 1.1 Commit `openspec/changes/bundled-chromium-default/` (proposal, specs, design, tasks) as the
  first commit. Docs only; no code.

## Commit 2: `feat: list bundled chromium first and make it the default`

Satisfies: browser-selection "Always-available bundled option"; tui "Create flow" and
"Change browser action" (order-based default, no reducer code).

- [x] 2.1 REFACTOR (green before and after): in `tests/unit/browser-selection/browser-catalog.test.ts`,
  add a test-local helper returning `list()` without `bundled`, and route the six first-entry
  detection tests (around L74, L93, L99, L107, L120, L140) through it. Run the file: stays green.
  Spec: Installed browsers keep table order.
- [x] 2.2 RED: add "lists the bundled browser first, then table order" in the same file. Linux probe
  `[chrome, brave]` expects ids `['bundled', 'brave', 'chrome']`. Triangulate by updating the
  L38-54 case to full objects `[bundled, brave]`, and add the nothing-installed `[bundled]` case.
  Run it and confirm it fails because bundled is last. Spec: Nothing installed, Bundled listed first.
- [x] 2.3 RED: in `tests/unit/shared/browser-choice.test.ts` expect `BROWSER_IDS` to be
  `['bundled', 'brave', ..., 'opera']` and update the title. Confirm failure.
- [x] 2.4 GREEN: edit `src/browser-selection/application/browser-catalog.ts` to return
  `[bundledBrowser, ...found]` (doc comment: bundled first, then table order), and
  `src/shared/domain/browser-choice.ts` to list `bundled` first (comment: ships with the tool, so
  it is the default and the fallback). Run both test files green.
- [x] 2.5 RED -> GREEN: in `tests/unit/repository/browser-docs.test.ts` assert the README browser
  section says bundled Chromium is first and preselected, and no longer says "first detected
  browser with a managed profile is preselected". Confirm RED, then edit `README.md` (L321-324:
  order and default, bundled + managed or first installed after a failed install; L333-334: the
  "first option" is the bundled Chromium). Spec: tui Create flow, Change browser action.
- [x] 2.6 Scenario guard (green on first run): in `tests/unit/tui/browser-options.test.ts` add the
  failed-install case: list `[bundled, brave]` with `setup-failed` yields `['brave']` and
  `chosenBrowser` 0/0 equal to `BRAVE_CHOICE` (managed). Spec: Bundled unavailable, Current browser
  missing and bundled unavailable. Leave `tests/support/tui-fixtures.ts` and reducers untouched.
- [x] 2.7 Realign (stay green): `tests/unit/composition/browser-views.test.ts` L112-125 and L164-173
  to `[BUNDLED_INSTALLED, ...]`; `tests/support/real-browser.ts` `catalogOf` lists
  `[BUNDLED, browser]` with the comment saying bundled first like the real catalogue.
- [x] 2.8 REFACTOR: tidy with tests green; run `pnpm format`.
- [x] 2.9 Commit as one work unit (code, tests and README together). Conventional Commit in English,
  body lines <= 100 chars, no AI attribution, no Co-Authored-By.

## Commit 3 (only if needed): `chore: ...` fixes from the gate

- [x] 3.1 Final gate, all must pass: `pnpm quality` (typecheck, lint:strict, format:check, deadcode,
  deps:check, test), then `pnpm test:coverage`, then `pnpm build`. Do not weaken
  `.dependency-cruiser.json`; never bypass hooks. If the gate forces a fix, fold it into the
  commit it belongs to when unpushed, otherwise add a small fix commit. Expected: no extra commit.

## Phase 3: verify remediation

- [x] R1 (W1) RED by mutation, then GREEN: add `tests/unit/tui/bundled-default-order.test.ts` with the
  production order (bundled first) for the create form default, an installed browser staying
  selectable, change-browser with a gone browser, and the failed-install first installed browser.
  Add `PRODUCTION_BROWSER_VIEWS` to `tests/support/tui-fixtures.ts`. Verified by mutation (prefer first
  installed over bundled): 3 new tests fail, then revert.
- [x] R2 (S1, S2) Add `production-services.test.ts` to the design consumer audit and file changes; retitle
  the `browser-views.test.ts` test to what it asserts.
- [x] R3 (W2) Add a Safety Net note to the apply-progress TDD evidence table.
- [x] R4 Gate: `pnpm quality`, `pnpm test:coverage`, `pnpm build` exit 0.
