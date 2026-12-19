# Design: Bundled Chromium as the default browser

## Technical Approach

Reorder at the single source of display order. `createBrowserCatalog().list()` returns `[bundledBrowser, ...found]` and `BROWSER_IDS` lists `bundled` first. Everything downstream already reads position 0, so the create form, the change-browser fallback and the main menu "Browsers:" line follow without code changes. Satisfies the `browser-selection` and `tui` deltas in `specs/`.

## Architecture Decisions

| Decision | Option | Tradeoff | Choice |
|---|---|---|---|
| Form default | Order-based (index 0, unchanged reducer) | Zero TUI code; relies on catalogue order | **Chosen** |
| | Explicit `defaultBrowserIndex` looking up `bundled` | Duplicates the rule in the TUI, needs its own failed-install branch, `preselectPicker` stays inconsistent | Rejected |
| Where to reorder | `browser-catalog.ts` (application) | One line, one owner of order | **Chosen** |
| | Sort in `browser-views.ts` or the TUI | Spreads the order rule across features | Rejected |
| TUI fixture `BROWSER_VIEWS` | Keep `[brave, bundled]` | Reducers are order-agnostic; about 15 tests use `[0]`/`slice(1)` | **Chosen** |
| | Reorder to mirror production | Large churn, no behavior gained | Rejected |

**Why order-based**: the catalogue already owns display order, and every consumer (`browsersLoaded`, `preselectPicker`, `labels()`) takes index 0, so moving bundled to the top changes all three the same way with no reducer code. After a failed install, `loadBrowserOptions` drops bundled, and index 0 already lands on the first installed browser. That covers the "Bundled unavailable" scenario with no extra branch.

## Data Flow

    catalog.list() -> [bundled, ...found]          (only change)
      ├─> browserViews.options() (order kept; profiles [managed, copies, ephemeral])
      │     └─> loadBrowserOptions (drops bundled if isBundledMissing)
      │           ├─> browsersLoaded: index 0/0 -> bundled+managed | first installed+managed
      │           └─> preselectPicker fallback: index 0 -> bundled
      ├─> browserViews.labels() -> ensureBrowser -> main menu "Browsers: Chromium (bundled), ..."
      └─> launch planner: Set of ids (order-agnostic)

## Consumer Audit

| Consumer | Order-sensitive? | Effect |
|---|---|---|
| `resolve-replay-browser.ts` `isCatalogued` | No (`includes`) | None; replay fallback unchanged |
| `generate-script.ts` | No (`includes`) | None; goldens unchanged |
| `profile-store.ts` `sweepStaleSessions` | Sequence only | Bundled sessions swept first; each browser is independent, tests are state-based |
| `browser-launch-plan.ts` | No (`Set`) | None |
| `tui-controller.ts` `otherBrowsers` | No (filters bundled) | None |
| Main menu "Browsers:" line | Yes | Bundled first (intended); render tests use literal labels, snapshots have none |
| `BrowserId` union type | No | Unchanged |
| `tests/integration/composition/production-services.test.ts` | Yes (first catalogue entry) | Expects bundled first over the real adapters; updated by the apply deviation |

## File Changes

| File | Action | Description |
|---|---|---|
| `src/browser-selection/application/browser-catalog.ts` | Modify | `[bundledBrowser, ...found]`; doc comment "bundled first, then table order" |
| `src/shared/domain/browser-choice.ts` | Modify | `bundled` first; comment: ships with the tool, so it is the default and the fallback |
| `README.md` | Modify | L321-324 order and default (bundled + managed, or first installed after a failed install); L333-334 the "first option" is the bundled Chromium |
| `tests/unit/browser-selection/browser-catalog.test.ts` | Modify | See Testing |
| `tests/unit/shared/browser-choice.test.ts` | Modify | Expected order and title |
| `tests/unit/composition/browser-views.test.ts` | Modify | Realign L112-125 and L164-173 to `[BUNDLED_INSTALLED, ...]`; stays green (views keep order) |
| `tests/unit/repository/browser-docs.test.ts` | Modify | README assertion (RED) |
| `tests/unit/tui/browser-options.test.ts` | Modify | Add the failed-install scenario with a bundled-first list |
| `tests/integration/composition/production-services.test.ts` | Modify | Expect the bundled-first catalogue over the real adapters (apply deviation) |
| `tests/support/real-browser.ts` | Modify | `catalogOf` lists `[BUNDLED, browser]` and its comment says bundled first, like the real catalogue |

Unchanged by decision: `reduce-form.ts`, `browser-picker.ts`, `browser-options.ts`, `reduce-browser-change.ts`, `tests/support/tui-fixtures.ts`.

## Testing Strategy

Order (strict TDD):

1. **Refactor (green before and after)**: detection tests in `browser-catalog.test.ts` at L74, L93, L99, L107, L120 and L140 destructure `[0]` and would start reading bundled. Route them through a test-local helper that returns `list()` without `bundled`.
2. **RED first**: `browser-catalog.test.ts` "lists the bundled browser first, then table order". Linux probe `[chrome, brave]` expects `['bundled', 'brave', 'chrome']`. Triangulate with L38-54 (`[bundled, brave]` full objects).
3. **RED**: `browser-choice.test.ts` expects `['bundled', 'brave', ..., 'opera']`.
4. **GREEN**: the two source edits.
5. **RED -> GREEN**: `browser-docs.test.ts` asserts the section says bundled Chromium is first and preselected, and no longer says "first detected browser with a managed profile is preselected". Then edit the README.
6. **Scenario guards (green on first run)**: `browser-options.test.ts` with `[bundled, brave]` and `setup-failed` expects `['brave']` and `chosenBrowser` 0/0 equal to `BRAVE_CHOICE` (managed).

## Threat Matrix

N/A: no routing, shell, subprocess, VCS/PR automation, executable-file classification or process-integration boundary.

## Migration / Rollout

No migration required. Stored recordings keep their `browser` fields, `BUNDLED_EPHEMERAL` and the replay fallback are untouched, and there is no version bump (PR #22 already sets 0.3.0).

## Open Questions

None.
