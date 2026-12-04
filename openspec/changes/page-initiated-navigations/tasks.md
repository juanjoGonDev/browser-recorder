# Tasks: Page-initiated navigations

Single PR (commits land on the existing PR #22, branch `feat/certificate-vault`), one
commit group per phase, no review budget. Every behavior task is RED (a named failing
test, seen failing for the right reason) -> GREEN (minimum code, then a second case to
triangulate) -> REFACTOR (tests green). Type-only contract tasks are verified by
`pnpm typecheck`. Tests never open browser windows (`BROWSER_RECORDER_HEADLESS=1`, no
literal `headless: false`), never touch real profiles, and write nothing under
`recordings/`. Limits: 40 lines per function, 300 per source file (800 per test), 3
parameters, complexity 10, depth 3. Do not weaken `.dependency-cruiser.json`. Tests live
in `tests/unit|integration/<feature>/`; every test is in a top-level `describe` named
after the module, uses `it`, and asserts real behavior. No version bump (0.3.0 is already
in PR #22). Commits are Conventional Commits in English, body lines at most 100 chars, no
AI attribution, no `Co-Authored-By`, never `--no-verify`. Tests stay in the same commit
as the behavior they verify.

Marker `[P]` = could run in a parallel worktree once Phase 1 is merged. Unmarked tasks
are sequential. Where the design and a spec disagree, the design wins; record it in
apply-progress and fix the docs in Phase 8.

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | 900 - 1,300 (about 70% tests, support code and fixtures) |
| 400-line budget risk | Medium, but not applicable: AGENTS.md sets no review budget |
| Chained PRs recommended | No (single-pr, no budget; work packages are commit groups) |
| Delivery strategy | single-pr |
| Chain strategy | size-exception (not needed: AGENTS.md "No review budget") |

Decision needed before apply: No
Chained PRs recommended: No
Chain strategy: size-exception
400-line budget risk: Medium

### Suggested Work Units (commit groups inside PR #22)

| Unit | Goal | Commit | Focused test command | Rollback boundary |
|------|------|--------|----------------------|-------------------|
| P0 | Spike (no commit) | none | scratch script, headless | nothing committed |
| P1 | Signal contract | `refactor: carry a page-initiated flag on navigation signals` | `pnpm typecheck && pnpm vitest run tests/unit/recording-capture` | port type, test support |
| P2 | Classifier rules | `feat: classify page-initiated navigations by initiator` | `pnpm vitest run tests/unit/recording-capture/classify-navigation.test.ts` | `classify-navigation.ts` |
| P3 | Timeline wiring | `feat: pass the page-initiated flag through the session timeline` | `pnpm vitest run tests/unit/recording-capture/session-timeline.test.ts` | `session-timeline.ts` |
| P4 | Tracker pairing | `feat: detect page-initiated navigations in the tracker` | `pnpm vitest run tests/unit/recording-capture/navigation-tracker.test.ts` | `navigation-tracker.ts` |
| P5 | Same-origin coalescing | `feat: merge wait-for-url steps only within one origin` | `pnpm vitest run tests/unit/recording-capture/coalesce-events.test.ts tests/unit/script-library/derive-certificate-origins.test.ts` | `coalesce-events.ts` |
| P6 | Integration | `test: cover page-initiated navigations in a headless browser` | `pnpm vitest run tests/integration/recording-capture/page-initiated-navigation.test.ts` | tests, fixture |
| P7 | Docs | `docs: describe page-initiated navigation capture` | `pnpm vitest run tests/unit/repository` | README |
| P8-P9 | Reconcile, gate | `docs: reconcile page-initiated specs with the design` | `pnpm quality && pnpm test:coverage && pnpm build` | docs |

## Phase 0: spike (no commit, scratchpad only)

- [x] 0.1 Headless Patchright probe (scratch script, never committed, `headless: true`): does a navigation started by `page.evaluate(() => location.assign(...))`, `form.submit()` and `location.reload()` emit `Page.frameRequestedNavigation`, and does the next main-frame `Page.frameStartedNavigating` carry the same URL? Also confirm `page.goto` and `page.reload` emit no request. Record the answer in apply-progress.
- [x] 0.2 Decision from 0.1 for Phase 6: if `page.evaluate`-started navigations emit the request event, the integration test triggers them with `page.evaluate` after advancing the fake clock (design "Determinism"); otherwise the fixtures navigate on their own timers (`setTimeout` inside the page) and the test waits for the commit instead of calling `page.evaluate`. Spec: recording-capture "Navigation fidelity".

## Phase 1: signal contract (own commit, before behavior)

- [x] 1.1 Type-only: add `readonly isPageInitiated: boolean` (with the doc comment from the design) to the `navigation` payload in `src/recording-capture/application/ports/browser-launcher.ts` and to `NavigationInput` in `classify-navigation.ts`. Verified by `pnpm typecheck`.
- [x] 1.2 `tests/support/session-signals.ts`: add an `isPageInitiated` option on the navigation signal builder, default `false`. Update every production emitter and test literal that fails to compile (the tracker's `announced` and `session-timeline.ts` pass `false`/the field through as needed, no behavior change yet).
- [x] 1.3 `pnpm typecheck` and `pnpm test` green with no behavior change. Commit `refactor: carry a page-initiated flag on navigation signals`.

## Phase 2: classifier rules (spec: recording-capture "Navigation fidelity")

Tests in `tests/unit/recording-capture/classify-navigation.test.ts`.

- [x] 2.1 RED "page-initiated, different URL": a page-initiated `navigate` to another URL gives `[wait-for-url url]` at 2.5 s and again at 10 s after the previous navigation with no action in between; triangulate with two different URLs. GREEN `pageInitiatedSteps` in `classify-navigation.ts`. Specs: "Form auto-submitted late", "Redirect page-initiated at 3.7 s".
- [x] 2.2 RED "page-initiated, same URL or reload": a page-initiated `reload` and a page-initiated `navigate` to the current URL give `[]` when no action came since the page's previous navigation and `[wait-for-url currentUrl]` when one did (`lastActionAtMs > lastNavigationAtMs`, hover and scroll do not count). GREEN `hasActedSince`, shared with `isRedirect`. Specs: "Self-reload without an action", "Click followed by a script reload".
- [x] 2.3 RED "flag ignored": the flag set on `push`, `replace`, `traverse` (back/forward) and unknown types changes nothing versus flag off. GREEN: apply the flag only to `navigate` and `reload`; history moves keep their rules first. Specs: "Back and forward", "Same-document navigation stays time-based".
- [x] 2.4 RED "flag off unchanged": with `isPageInitiated: false`, reload is `reload`, typed URL at 5 s is `goto`, a click followed by a navigation within 1000 ms (redirect within 1500 ms) is `wait-for-url`. GREEN: existing rules untouched. Specs: "Reload", "Typed URL", "Action-triggered navigation without a page signal".
- [x] 2.5 REFACTOR: functions under 40 lines, `isRedirect` and the new rule share the predicate. Commit `feat: classify page-initiated navigations by initiator`.

## Phase 3: session timeline (spec: recording-capture "Navigation fidelity")

Tests in `tests/unit/recording-capture/session-timeline.test.ts`. Needs P1.

- [x] 3.1 RED "flag passed": a navigation signal with `isPageInitiated: true` reaches `classifyNavigation` (observable as a `wait-for-url` at 3 s with no action); the same signal with `false` yields `goto`. GREEN `session-timeline.ts` passes the flag.
- [x] 3.2 RED "dropped reload resets the window": a page-initiated reload that classifies to `[]` still updates `lastNavigationAtMs`, so a following page-initiated same-URL navigation with a click in between is judged against the dropped reload's time. GREEN: `lastNavigationAtMs` updates on every navigation, dropped and same-document included. Spec: design "Timeline state".
- [x] 3.3 RED "owner chain": signals `ServiceRedirect`, `AuthenticateCitizen`, `icp/acEntrada` (page-initiated, same page, after a click) fold into events and, after coalescing (P5 adds the final shape), none is lost to a `goto`; here assert the three `wait-for-url` events in order before coalescing. GREEN: no change expected beyond 3.1; fix any gap.
- [x] 3.4 REFACTOR and commit `feat: pass the page-initiated flag through the session timeline`.

## Phase 4: tracker pairing (spec: recording-capture "Navigation fidelity")

Tests in `tests/unit/recording-capture/navigation-tracker.test.ts` with FakeCdp. Needs P1; independent of P2/P3 `[P]`.

- [x] 4.1 RED "pairs": a main-frame `Page.frameRequestedNavigation` (`disposition: currentTab`) for URL U followed by a main-frame `Page.frameStartedNavigating` for U reports `isPageInitiated: true`. GREEN: `Started.url`, `Requested` type and the pairing helper in `navigation-tracker.ts`, `announced` carries the flag. Triangulate with a second URL.
- [x] 4.2 RED "302 commit": the committed URL differs from the requested one (redirect) but the started URL equals the request, so the flag is still true. GREEN: pair on the started URL, not the committed one.
- [x] 4.3 RED "no request": a start without a preceding request is `false` (browser-started `goto`/reload). Spec: "Typed URL".
- [x] 4.4 RED "new tab": a request with a `newTab`/`newWindow`/`download` disposition is ignored, so the next current-tab start is `false`. Spec: "New tab, window or download request does not count".
- [x] 4.5 RED "child frame": requests and starts for a child frame are ignored for pairing. Scope: main frame only.
- [x] 4.6 RED "URL mismatch": a request for U followed by a start for V is `false` (unrelated `goto`), and the pending request is cleared.
- [x] 4.7 RED "cancelled then goto": request for U, cancelled (no start), then the user starts V: `false`; then a later start for U is also `false` because every start clears the pending request. Spec: "Cancelled request does not carry over".
- [x] 4.8 RED "consumed once": one request pairs with exactly one start; a second start for the same URL is `false`.
- [x] 4.9 REFACTOR: extract the history reporter so each function is under 40 lines, `pnpm deps:check`. Commit `feat: detect page-initiated navigations in the tracker`.

## Phase 5: same-origin coalescing (spec: recording-capture "Coalescing", script-library "Certificate origin derivation")

Needs P1. `[P]` with P2 to P4.

- [x] 5.1 RED `tests/unit/recording-capture/coalesce-events.test.ts` "same origin": consecutive `wait-for-url` on the same page and the same origin merge into the last one (convert the existing merge case to absolute URLs); triangulate with two origins different only by port. GREEN `coalesce-events.ts`.
- [x] 5.2 RED "cross-origin kept": consecutive `wait-for-url` on different origins (`sede.test`, `pasarela.clave.test`, `pasarela-ident.clave.test`) all stay; a chain returning to an earlier origin keeps every origin change; a `goto` followed by its redirect `wait-for-url` keeps both. GREEN: supersede only when page and origin match.
- [x] 5.3 RED "unparseable kept": a relative or invalid URL never merges, even next to an identical string. GREEN: `URL` parse failure means no merge.
- [x] 5.4 RED `tests/unit/script-library/derive-certificate-origins.test.ts` "per-origin chain": a recording with `wait-for-url` steps `https://sede.test/icp/acEntrada`, `https://pasarela.clave.test/Proxy2/ServiceProvider`, `https://pasarela-ident.clave.test/IdP2/AuthenticateCitizen`, `https://sede.test/icp/acEntrada` derives the three origins in first-seen order; a non-https hop is ignored. Expected green with `derive-certificate-origins.ts` unchanged (the design keeps it unchanged); if it is red, the fix belongs in P5's coalescing, not in the derivation.
- [x] 5.5 REFACTOR and commit `feat: merge wait-for-url steps only within one origin`.

## Phase 6: integration with a local fixture (spec: recording-capture, all navigation scenarios)

`tests/integration/recording-capture/page-initiated-navigation.test.ts` (new), `useSessionRig`, headless, local server on port 0, no external host. Needs P2 to P5 and the spike outcome (0.2).

- [x] 6.1 `tests/fixtures/site/auto-post.html`: a page whose script submits a POST form to `nav-b.html` after a delay (delay via query or constant, injected so the test controls timing). Reuse `nav-a.html`/`nav-b.html` if present.
- [x] 6.2 RED, one case each, signals folded through `applySignal` and classified: a POST auto-submitted about 2 s later records `wait-for-url`; a redirect about 3 s later records `wait-for-url`; a self-reload with no action records no step; a link click records `click` then `wait-for-url`; `page.goto` records `goto`; `page.reload` records `reload`. Trigger per spike 0.2 (`page.evaluate` after advancing the fake clock, or fixture timers). GREEN: fix any wiring gap found (none expected).
- [x] 6.3 Skip the file unless headless Chromium is available. The browser is headless through `tests/support/persistent-context.ts` and ESLint rejects a literal `headless: false`; the file asserts nothing about the environment variable. Commit `test: cover page-initiated navigations in a headless browser`.

## Phase 7: documentation

- [x] 7.1 `README.md`: update the "What is captured" navigation list (page-initiated navigations record `wait-for-url` at any delay; page-initiated reload/same URL only after an action; browser-started keep `goto`/`reload`) and the replay waits paragraph (each recorded cross-origin hop must recur on replay or the step fails after 30 s, naming the step). RED first if a repository docs test exists for the README (`tests/unit/repository/community-files.test.ts`): assert the new wording. English, none of the banned words. Commit `docs: describe page-initiated navigation capture`.

## Phase 8: spec and design reconciliation

- [x] 8.1 Reword the delta specs to the design ("merge consecutive `wait-for-url` only within the same page and the same origin"): in `specs/script-library/spec.md` the scenario "Intermediate hops of a login chain" (replace "captured as one merged `wait-for-url` step" with one wait per consecutive same-origin run); in `specs/recording-capture/spec.md` the scenario "Page-initiated chain keeps intermediate origins" (replace "does not need one step per hop" with "one wait per consecutive same-origin run") and the "Coalescing" requirement text ("on the same page and origin"; drop the claim that merging never loses origins in favor of "cross-origin hops stay as separate steps").
- [x] 8.2 Record the reconciliation in apply-progress (design wins for frozen contracts), tick the two Open Questions in `design.md`, and update file names or signatures that changed during apply.
- [x] 8.3 Commit `docs: reconcile page-initiated specs with the design`.

## Phase 9: final gate

- [x] 9.1 `pnpm quality` (`typecheck`, `lint:strict`, `format:check`, `deadcode`, `deps:check`, `test`); run `pnpm format` first if needed.
- [x] 9.2 `pnpm test:coverage` (thresholds hold) and `pnpm build`.
- [x] 9.3 Confirm `package.json` `version` is still 0.3.0, no stray `recordings/` content is staged, and no window opened during tests. Push only when the owner asks.

## Phase 10: verify remediation (verify-report.md)

- [x] 10.1 R1 (C1) Delete the test that asserts `BROWSER_RECORDER_HEADLESS` without running production code; reword 6.3.
- [x] 10.2 R2 (W1) Flagged `push` and `replace` to a different URL with no recent action stay time-based (`goto`); confirmed by mutation.
- [x] 10.3 R3 (S7) `hasActedSince` edge tests: equal timestamps, no previous navigation, no action history; confirmed by mutation.
- [x] 10.4 R4 (S8) Remove the unreachable guard in `coalesce-events.ts` `isSameOriginWait`; commit `refactor:`.
- [x] 10.5 R5 (W3) Spec delta `script-generation` (ADDED "Only navigating actions arm the navigation log"), design note, RED test, GREEN fix; commit `fix:`.
- [ ] 10.6 R6 (docs) README time-window fallback and wording, spec scenario rename, design reload sentence, apply-progress corrections; commit `docs:`.
- [ ] 10.7 Final gate: `pnpm quality`, `pnpm test:coverage`, `pnpm build`.

## Dependency summary

P0 (spike) first. P1 alone next. P2, P3 (needs P1; its owner-chain check is complete after P5), P4 and P5 `[P]` after P1. P6 needs P2 to P5 and the spike outcome. P7 needs P2 to P5. P8 needs P5 and P6. P9 is last.
