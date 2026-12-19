```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:c5a59c70bdc4cde8ee52ab2b815e3924c6fa06e30032bd868d4a4fc6508430d6
verdict: pass
blockers: 0
critical_findings: 0
requirements: 3/3
scenarios: 16/16
test_command: pnpm quality
test_exit_code: 0
test_output_hash: sha256:09c154873c5b74983b892b4f0aba48630d0db68ebb1a8bef77174864c92da908
build_command: pnpm build
build_exit_code: 0
build_output_hash: sha256:5e89fc4365757b17c1a042f6b6ca33d3427f7e95229244de46b6e3fb839a82c6
```

## Verification Report

**Change**: bundled-chromium-default
**Version**: delta specs: browser-selection (MODIFIED x1), tui (MODIFIED x2)
**Mode**: Strict TDD
**Candidate**: commit fef25bb (`feat`) on top of 76f7333 (`docs`).
**Isolation**: detached worktree created with `git worktree add --detach` at fef25bb, installed with `pnpm install --frozen-lockfile --offline` (exit 0). The first worktree folder was named `verify-bundled`, and `production-services.test.ts > resolves the package and the tool-owned data folder from the module` failed only because it expects the checkout folder to be named `browser-recorder`. The worktree was re-created at `verify-bundled/browser-recorder`. All gates and mutation probes below come from that second worktree. It was removed with `git worktree remove --force` and is gone.
**Evidence revision**: sha256 of `fef25bb commit id + quality log + coverage log + build log`.
**Persistence**: the validator is unavailable (gentle-ai 3.7.0 has no `sdd-verify-validate` command). The report is persisted because the orchestrator explicitly asked for it. The envelope counts were checked by hand against the specs: 3 requirements, 16 scenarios.

### Completeness
| Metric | Value |
|--------|-------|
| Tasks total | 10 |
| Tasks complete | 10 |
| Tasks incomplete | 0 |

### Build & Tests Execution
**Build**: Passed. `pnpm build` exit 0 (`build_output_hash` above).

**Tests**: 3474 passed / 0 failed / 7 skipped (310 files passed, 2 skipped). `pnpm quality` exit 0: typecheck (node, in-page, tests), `lint:strict` (0 warnings), `format:check`, `deadcode` (knip), `deps:check` (no violations, 337 and 697 modules), `test`.

**Coverage**: `pnpm test:coverage` exit 0 (log sha256:c72d50a2890b5dfd71a98819c23d27ffa68d643eafc8bdbcb6a44eab5b50ac34). All files: 98.19% statements, 94.89% branches, 98.21% functions, 98.97% lines. The per-file threshold (85% statements and lines) holds.

### Mutation probes
| ID | Mutation | Result | Tests that failed |
|----|----------|--------|-------------------|
| M1 | Catalogue returns `[...found, bundledBrowser]` (bundled last again) | KILLED (3) | `browser-catalog.test.ts` > lists an installed macOS Brave with its executable and data folder; > lists the bundled browser first, then table order; `production-services.test.ts` > composes services over the real adapters without touching a browser |
| M2 | `BROWSER_IDS` lists `bundled` last again | KILLED (1) | `browser-choice.test.ts` > lists the supported browsers with the bundled one first |
| M3 | TUI prefers the first installed browser: `browsersLoaded` and the `preselectPicker` fallback pick the first non-bundled option | SURVIVED | none (full suite: 3474 passed). See W1. |
| M4 | `loadBrowserOptions` keeps bundled after a failed install | KILLED (3) | `browser-options.test.ts` > drops the bundled browser after a failed install; > lands on the first installed browser after a failed install of a bundled-first list; `tui-controller.test.ts` > records with Brave and never offers the bundled browser |
| M5 | README restored from c362184 | KILLED (1) | `browser-docs.test.ts` > says the bundled Chromium is listed first and preselected |

4 of 5 mutants killed. Both requested probes (M1, M2) are killed.

### Spec Compliance Matrix
| Requirement | Scenario | Test | Result |
|-------------|----------|------|--------|
| browser-selection: Always-available bundled option | Nothing installed | `browser-catalog.test.ts` > lists exactly the bundled browser when nothing is installed; > lists only the bundled browser on an unknown OS | COMPLIANT |
| browser-selection: Always-available bundled option | Bundled listed first | `browser-catalog.test.ts` > lists the bundled browser first, then table order (M1 killed) | COMPLIANT |
| browser-selection: Always-available bundled option | Installed browsers keep table order | `browser-catalog.test.ts` > lists the bundled browser first, then table order (Linux probe `[chrome, brave]` gives `bundled, brave, chrome`) | COMPLIANT |
| tui: Create flow | Invalid URL | `tui-controller.test.ts` > shows an inline error and does not start for an invalid URL | COMPLIANT (unchanged) |
| tui: Create flow | Empty URL | `tui-controller.test.ts` > starts on a blank page when the URL is empty | COMPLIANT (unchanged) |
| tui: Create flow | Pickers | `tui-controller-pickers.test.ts` > starts on Chrome with the copy of Profile 2 after cycling both pickers | COMPLIANT (unchanged) |
| tui: Create flow | Bundled is the default | `browser-catalog.test.ts` > lists the bundled browser first, then table order; `browser-views.test.ts` > lists the bundled browser first with managed and ephemeral only; `production-services.test.ts` > composes services over the real adapters without touching a browser; `app-reducer.test.ts` > stores the loaded browsers and starts at the first option | COMPLIANT (compositional, W1) |
| tui: Create flow | Installed browser stays selectable | `tui-controller.test.ts` > restarts the profile choice when another browser is picked; `tui-controller-pickers.test.ts` > starts on the managed profile of Chrome when the profile is left alone | COMPLIANT (compositional, W1) |
| tui: Create flow | Only bundled | `tui-controller.test.ts` > preselects the bundled browser when it is the only one; `browser-catalog.test.ts` > lists exactly the bundled browser when nothing is installed | COMPLIANT |
| tui: Create flow | Bundled unavailable | `browser-options.test.ts` > lands on the first installed browser after a failed install of a bundled-first list; `tui-controller.test.ts` > records with Brave and never offers the bundled browser (M4 killed) | COMPLIANT |
| tui: Change browser action | Preselected and saved | `tui-controller-browser-change.test.ts` > saves a changed choice, closes the mode and shows the new browser | COMPLIANT (unchanged) |
| tui: Change browser action | Cancel | `tui-controller-browser-change.test.ts` > writes nothing on Esc | COMPLIANT (unchanged) |
| tui: Change browser action | Current browser missing | `tui-controller-browser-change.test.ts` > preselects the first option when the current browser is not detected; `browser-picker.test.ts` > falls back to the first option when the browser is not detected; `browser-catalog.test.ts` > lists the bundled browser first, then table order | COMPLIANT (compositional, W1) |
| tui: Change browser action | Current browser missing and bundled unavailable | `browser-options.test.ts` > drops the bundled browser after a failed install; `browser-picker.test.ts` > falls back to the first option when the browser is not detected | COMPLIANT (compositional, W1) |
| tui: Change browser action | Copy-of-real profile | `reduce-browser-change.test.ts` > preselects the current browser and profile; `tui-controller-browser-change.test.ts` > saves a profile change made in the profile field | COMPLIANT (unchanged) |
| tui: Change browser action | Empty library | `tui-controller-browser-change.test.ts` > does nothing with b on an empty library | COMPLIANT (unchanged) |

**Compliance summary**: 16/16 scenarios compliant. Four are compliant only by composition: catalogue order plus order-agnostic TUI tests (W1).

### Correctness (Static Evidence)
| Requirement | Status | Notes |
|------------|--------|-------|
| browser-selection: Always-available bundled option | Implemented | `createBrowserCatalog().list()` returns `[bundledBrowser, ...found]`. `bundled` is always present, and the detected browsers keep table order. |
| tui: Create flow | Implemented | `browsersLoaded` sets index 0/0. Index 0 is bundled, and the first bundled profile is `managed` (`browser-views.ts` `toOption`). After a failed install, `start()` dispatches `setup-failed`, `setupFailed` sets `isBundledMissing: true`, and `loadBrowserOptions` drops bundled, so index 0/0 is the first installed browser with `managed`. |
| tui: Change browser action | Implemented | `library-flow.ts` `detect()` uses the same `loadBrowserOptions`, and the `preselectPicker` fallback takes index 0: bundled when it is offered, otherwise the first installed browser. |

**Checks the orchestrator asked for**

- README claim ("The bundled Chromium with a managed profile is preselected; when its install fails, the first installed browser is preselected instead."): TRUE. The install-failure path exists in `src/tui/application/tui-controller.ts` `start()`. Both the `kind: 'failed'` result and a thrown error dispatch `setup-failed`. `src/tui/domain/reduce-setup.ts` `setupFailed` then sets `isBundledMissing: true`, and `src/tui/application/browser-options.ts` `loadBrowserOptions` filters bundled out for both the create form and the change form. M4 proves that tests guard this path.
- Any installed browser can still be picked: `cyclePicker` is order-agnostic, and the views offer every catalogued browser. Covered by the controller picker tests.
- Replay fallback is unchanged: `resolve-replay-browser.ts` was not touched (`git diff c362184 fef25bb` shows no change under `src/browser-selection/domain`, `src/tui` or `src/composition`). `resolve-replay-browser.test.ts` passes (6 tests). `BROWSER_IDS` is used there only through `includes`.
- The change-browser form preselects bundled when the recording's browser is gone: `preselectPicker` falls back to index 0, which is bundled in the production order. This is compositional only (W1).
- Apply deviation in `tests/integration/composition/production-services.test.ts` (`options.at(-1)` to `options[0]`): SOUND. After the change, the old assertion fails on any machine with an installed browser. The new assertion states the new contract against the real catalogue. On this macOS host it killed M1. On a host with no installed browser, `[bundled]` makes both forms equivalent, so it adds no false failure. It changes no source, and the test only probes file existence, so no real profile is read.

### Coherence (Design)
| Decision | Followed? | Notes |
|----------|-----------|-------|
| Form default is order-based (index 0, reducer unchanged) | Yes | `reduce-form.ts`, `browser-picker.ts`, `browser-options.ts` and `reduce-browser-change.ts` are unchanged. |
| Reorder in `browser-catalog.ts` only | Yes | One line in `list()`, plus the doc comment. |
| Keep the TUI fixture `BROWSER_VIEWS` as `[brave, bundled]` | Yes | This is a design decision, and it causes the W1 gap. |
| `BROWSER_IDS` lists bundled first, with an updated comment | Yes | |
| README L321-324 and L333-334 | Yes | Order, default, failed-install fallback, and "first option, the bundled Chromium". |
| Consumer audit | Partial | It missed `production-services.test.ts`. The gap is recorded in apply-progress but not in `design.md` (S1). |

### TDD Compliance
| Check | Result | Details |
|-------|--------|---------|
| TDD Evidence reported | Yes | Table in apply-progress.md |
| All tasks have tests | Yes | 8 of 8 code tasks name a test file. 1.1 is docs only, and 3.1 is the gate. |
| RED confirmed (tests exist) | Yes | All named test files exist. RED for 2.2, 2.3 and 2.5 is reproduced by M1, M2 and M5. |
| GREEN confirmed (tests pass) | Yes | All named files pass in the `pnpm quality` run. |
| Triangulation adequate | Yes | Catalogue: linux `[chrome, brave]`, mac `[bundled, brave]` full objects, nothing installed `[bundled]`. Failed install: the existing case plus the bundled-first case. |
| Safety Net for modified files | Warning | The table has no Safety Net column. Only 2.1 states a baseline (12 green). See W2. |

**TDD Compliance**: 5/6 checks passed

### Test Layer Distribution
| Layer | Tests | Files | Tools |
|-------|-------|-------|-------|
| Unit | 44 | 5 | vitest (`browser-catalog` 12, `browser-choice` 5, `browser-views` 8, `browser-docs` 13, `browser-options` 6) |
| Integration | 4 | 1 | vitest (`production-services`, real catalogue and real adapters, no browser launched) |
| E2E | 0 | 0 | not needed: no browser boundary changed |
| **Total** | **48** | **6** | |

`tests/support/real-browser.ts` (`catalogOf`) is support code for the opt-in real-browser tests, which are skipped by default.

### Changed File Coverage
| File | Line % | Branch % | Uncovered Lines | Rating |
|------|--------|----------|-----------------|--------|
| `src/browser-selection/application/browser-catalog.ts` | 100 | 100 | none | Excellent |
| `src/shared/domain/browser-choice.ts` | 100 | 100 | none | Excellent |

**Average changed file coverage**: 100%. Related unchanged files: `src/tui/application/browser-options.ts` 100/100, `src/tui/domain/browser-picker.ts` 100 lines / 89.47 branches.

### Assertion Quality
**Assertion quality**: All assertions verify real behavior. No tautologies, no ghost loops, and no orphan empty checks. Every changed test calls production code (`createBrowserCatalog`, `createBrowserViews`, `loadBrowserOptions`, `chosenBrowser`, `createProductionServices`), or reads the real README or the `BROWSER_IDS` constant. One title is imprecise (S2).

### Quality Metrics
**Linter**: No errors (`lint:strict`, max-warnings 0)
**Type Checker**: No errors (node, in-page, tests)

### Commits and AGENTS.md
- 76f7333 `docs: plan bundled chromium as default browser` and fef25bb `feat: list bundled chromium first and make it the default`. Both are Conventional Commits in English, with body lines of at most 100 characters and no AI attribution or `Co-Authored-By`.
- No version bump: `package.json` is already 0.3.0 (PR #22), as planned.
- `.dependency-cruiser.json` is unchanged, and no feature imports another feature.

### Issues Found
**CRITICAL**: None

**WARNING**:
- W1 (TUI-layer regression gap): the preselection of bundled Chromium is protected only by catalogue order. The TUI fixture `BROWSER_VIEWS` still models the old order `[brave, bundled]`, and every TUI test asserts "index 0", which is Brave in those tests. Mutant M3 (the TUI prefers the first installed browser over bundled in both `browsersLoaded` and the `preselectPicker` fallback) survives the full suite. Affected scenarios: Bundled is the default, Installed browser stays selectable, Current browser missing, and Current browser missing and bundled unavailable. Suggested fix: add one controller test with `fake.browsers = [bundled, brave, chrome]` that confirms the form and expects `BUNDLED_CHOICE` (managed). Add one change-browser test with a bundled-first list and a missing current browser that expects bundled to be preselected. Add one with `setup-failed` that expects Brave.
- W2 (TDD evidence): the TDD Cycle Evidence table has no Safety Net column. Modified test files without a stated baseline: `browser-views.test.ts`, `browser-options.test.ts`, `browser-docs.test.ts`, `browser-choice.test.ts`, `production-services.test.ts`, `tests/support/real-browser.ts`.

**SUGGESTION**:
- S1: add `tests/integration/composition/production-services.test.ts` to the `design.md` File Changes table and Consumer Audit, so the docs match the apply deviation.
- S2: `browser-views.test.ts` > "lists the bundled browser first with managed and ephemeral only" gets a catalogue that is already bundled-first, so it proves that the views keep the order and the bundled profile set, not that the views put bundled first. A title such as "keeps the catalogue order and offers bundled managed and ephemeral only" would match what it asserts.
- S3: `BROWSER_IDS` order has no runtime effect (`includes` lookups and the order of `sweepStaleSessions`). Its only guard is the literal-order test (M2). This is acceptable as documentation of picker order, and no action is needed.

### Verdict
PASS WITH WARNINGS
All 10 tasks are done, all gates exit 0, all 16 scenarios pass, and the README claim holds. W1 is a regression-protection gap at the TUI layer, not a defect in the current behavior.

## Post-verify remediation

The findings below were addressed after this report was written. The verdict above is unchanged: it records the state at verification time.

- W1 (TUI-layer regression gap): closed by `e4b5346` (`test: guard the bundled default against catalogue order regressions`), which adds `tests/unit/tui/bundled-default-order.test.ts` over the production catalogue order.
- W2 (TDD evidence, no Safety Net column): closed by `2f56f0e` (`docs: record the bundled default verify remediation`), which adds a Safety Net note to the apply-progress TDD evidence table.
