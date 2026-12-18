# Proposal: Bundled Chromium as the default browser

## Intent

A new recording preselects the first detected installed browser (for example Brave). The end client may not have that browser, and the owner does not want recordings to depend on extra installs. Patchright's bundled Chromium ships with the tool, so it becomes the first and preselected option. Installed browsers stay selectable.

## Scope

### In Scope
- The catalogue lists `bundled` ("Chromium (bundled)") first, then detected browsers in table order.
- The new-recording form preselects bundled Chromium with `Managed (keeps logins)`: profile index 0, which is today's default mode, kept as is.
- `BROWSER_IDS` lists `bundled` first; its comment is updated.
- README "Browsers and profiles" section.
- Spec deltas listed below.

### Out of Scope
- Migrating existing recordings (they keep their stored choice).
- Replay fallback (`resolve-replay-browser.ts`) and `BUNDLED_EPHEMERAL` for recordings without browser fields.
- Hiding installed browsers or remembering the last choice.
- CLI (it only replays; it has no record path).
- Version bump (PR #22 already sets 0.3.0).

## Capabilities

### New Capabilities
None

### Modified Capabilities
- `browser-selection`: "Always-available bundled option" lists `bundled` first instead of last.
- `tui`: "Create flow" lists bundled first; the default is bundled + `managed`, or the first detected browser + `managed` when bundled is unavailable after a failed install. "Change browser action": the "first option" fallback now lands on bundled Chromium (scenario clarified).

## Approach

Reorder at the single source of display order: `createBrowserCatalog().list()` returns `[bundledBrowser, ...found]`. `browsersLoaded` already sets `browserIndex: 0` and `profileIndex: 0`, so the reducer needs no change. Moving the option, not only preselecting it, is the smallest change that gives both results: the cursor starts at the top, and the change-browser "first option" fallback (`preselectPicker`) lands on bundled, which matches the replay fallback. The design may still name the default explicitly instead of relying on index 0.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `src/browser-selection/application/browser-catalog.ts` | Modified | Bundled first |
| `src/shared/domain/browser-choice.ts` | Modified | `BROWSER_IDS` order and comment |
| `src/tui/domain/reduce-form.ts` | Unchanged | Index 0 is now bundled |
| `README.md` | Modified | Order and default |
| `tests/unit/{browser-selection,shared,composition,tui}` | Modified | Order assertions |

Side effect: the main menu "Browsers:" line lists bundled first.

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Bundled missing after a failed install (filtered out by `loadBrowserOptions`) | Low | Index 0 falls to the first installed browser; add a scenario |
| Users expect their installed browser | Low | One keypress away; README explains |
| Hidden order assumptions in tests | Low | Update them under strict TDD |

## Rollback Plan

Revert the commit group: restore `[...found, bundledBrowser]`, the `BROWSER_IDS` order, the README and the spec deltas. No data changes, so recordings are unaffected.

## Dependencies

- None beyond PR #22.

## Success Criteria

- [ ] With Brave and Chrome detected, the list is `[bundled, brave, chrome]` and a new recording preselects bundled + `managed`.
- [ ] With bundled unavailable, the first installed browser + `managed` is preselected.
- [ ] Existing recordings keep their browser; replay fallback is unchanged.
- [ ] `pnpm quality`, `pnpm test:coverage` and `pnpm build` pass.
