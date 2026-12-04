# Apply progress: bundled-chromium-default

Mode: Strict TDD. All 10 tasks complete (1.1, 2.1 to 2.9, 3.1; no extra fix commit needed).

## TDD Cycle Evidence

| Task | Test file | RED | GREEN | Triangulation | REFACTOR |
|---|---|---|---|---|---|
| 1.1 | n/a (docs) | n/a | commit `docs: plan bundled chromium as default browser` | n/a | n/a |
| 2.1 | browser-catalog.test.ts | n/a (refactor), baseline 12 green | 12 green after `listInstalled` helper | six first-entry tests routed through it | helper added |
| 2.2 | browser-catalog.test.ts | 2 failed: order was `brave, chrome, bundled` | 12 green after 2.4 | linux `[chrome, brave]`, mac `[bundled, brave]` full objects, nothing installed `[bundled]` | none |
| 2.3 | browser-choice.test.ts | 1 failed: `bundled` was last | green after 2.4 | type test and default test unchanged | none |
| 2.4 | both above | confirmed by stashing `src` | 103 green (shared + browser-selection) | two source files, three order cases | doc comments updated |
| 2.5 | browser-docs.test.ts | 1 failed: README still said first detected browser | 13 green after README edit | first, then, preselected, no old phrase, fallback wording | none |
| 2.6 | browser-options.test.ts | green on first run (scenario guard, per task) | passes: `[bundled, brave]` + `setup-failed` yields `['brave']`, chosen is `BRAVE_CHOICE` | complements the existing failed-install case | none |
| 2.7 | browser-views.test.ts, real-browser.ts | stay green | green | labels and options bundled first | none |
| 2.8 | all | n/a | `pnpm format` clean | n/a | formatted |
| 2.9 | all | n/a | commit below | n/a | n/a |
| 3.1 | gate | n/a | `pnpm quality` exit 0 (310 files passed, 3474 tests), `pnpm test:coverage` exit 0, `pnpm build` exit 0 | n/a | n/a |

Safety Net note: the table has no Safety Net column because the baseline was the green full suite
before each task (3474 tests at the start of Commit 2). Files modified without a RED of their own had
that baseline and stayed green: `browser-views.test.ts`, `browser-options.test.ts`,
`browser-docs.test.ts`, `browser-choice.test.ts`, `production-services.test.ts`,
`tests/support/real-browser.ts`.

## Phase 3: verify remediation

| Task | Test file | RED | GREEN | Triangulation | REFACTOR |
|---|---|---|---|---|---|
| R1 | bundled-default-order.test.ts | RED by mutation: TUI prefers the first installed browser in `browsersLoaded` and `preselectPicker`; 3 of 4 new tests failed, the failed-install test correctly passes | 4 green on real code after reverting | create form, installed selectable, change-browser with a gone browser, failed install | `PRODUCTION_BROWSER_VIEWS` fixture added |
| R2 | browser-views.test.ts | n/a (title only) | green | n/a | n/a |
| R3 | n/a (docs) | n/a | n/a | n/a | n/a |

Decision: `BROWSER_VIEWS` keeps its Brave-first order. Swapping it failed 26 position-based tests in 9
files that only need a generic two-browser list. The production order lives in the new
`PRODUCTION_BROWSER_VIEWS` fixture and its own test file, and the generic fixture is documented as such.

## Work Unit Evidence

| Evidence | Value |
|---|---|
| Focused tests | `pnpm vitest run tests/unit/shared tests/unit/browser-selection tests/unit/repository/browser-docs.test.ts`: all green |
| Runtime harness | N/A: no routing, subprocess or browser boundary changed; real-catalogue integration test `production-services.test.ts` runs in the gate |
| Rollback boundary | revert the feat commit (2 source files, README, tests); planning docs commit is independent |

## Deviations from design

- Design Consumer Audit missed `tests/integration/composition/production-services.test.ts`, which asserted
  `options.at(-1)` is `bundled` against the real catalogue. Changed to `options[0]` (surfaced by the gate).
  No source impact.
