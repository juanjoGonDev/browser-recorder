# Design: Page-initiated navigations

## Technical Approach

The tracker pairs `Page.frameRequestedNavigation` with the next main-frame `Page.frameStartedNavigating` and reports `isPageInitiated`. The pure classifier applies initiator rules first; time windows stay the fallback. Coalescing merges `wait-for-url` only within one origin, so derived certificate origins keep every committed hop.

## Architecture Decisions

| Decision | Choice | Rejected | Rationale |
|---|---|---|---|
| Pairing | Keep the URL of the last main-frame `currentTab` request; the next main-frame start is page-initiated when its URL equals it; every start clears it | Time heuristics; frame-only pairing | Browser starts never emit a request (spike). Clearing stops a cancelled request carrying over; URL equality stops pairing with an unrelated `goto` |
| Policy location | Tracker reports the raw pairing; the classifier applies it to `navigate` and `reload` only | Tracker filters by type | Rules stay in the pure domain |
| "Acted since" | `lastActionAtMs > lastNavigationAtMs`, a helper shared with `isRedirect` | Per-page "last document" field | Same predicate, no new state |
| Hop origins | A `wait-for-url` supersedes the previous one only on the same page and origin; unparseable URLs never merge | (B) never merge; (C) store origins or a `via` list; (D) rely on `certificateRequests` | Below |

### Why same-origin merging

- (C) changes the event contract for data events already carry.
- (D) fails with an assigned certificate: requests never extend it, derived origins do (`withAssignment`).
- (B) waits for every same-origin bounce, adding steps that may vary.
- Replay gives each wait the first unconsumed log entry after the arm. Per-origin anchors keep a chain returning to an earlier URL in step; one merged `icp/acEntrada` wait could match the first hop and release the next step mid-chain.
- Cost: each kept cross-origin hop must recur on replay, or its step fails after 30 s, naming the step.

Owner chain: waits for `ServiceRedirect`, `AuthenticateCitizen`, `icp/acEntrada`. `derive-certificate-origins.ts` is unchanged.

### Passive steps do not arm the replay log

Late page-initiated hops are `wait-for-url`. Replay arms the navigation log on every non-follow-up step, so a `scroll` or `hover` recorded between the triggering click and such a hop re-armed the log after the hop had committed, and the wait timed out after 30 s. `render-step.ts` now names `scroll` and `hover` passive (`isPassive`); `generate-script.ts` emits `rt.at(offset, { isPassive: true })` and `rt.at` skips `settling.arm()` for them. Chosen conservatively: `press`, `check`, `fill`, `select-option`, `drag-and-drop` and `dblclick` can submit or auto-navigate, so they keep arming. Spec: script-generation delta "Only navigating actions arm the navigation log". The goldens change only in those `rt.at` calls and in the `at` runtime.

### Timeline state

`lastNavigationAtMs` (per page) updates on every navigation, dropped and same-document included. `lastActionAtMs` is session-wide and skips hover and scroll, as in `isRedirect`.

## Data Flow

    CDP requested/started/navigated -> navigation-tracker -> page-wiring (unchanged)
      -> PageSignal 'navigation' -> session-timeline -> classifyNavigation
      -> coalesce-events -> events -> deriveCertificateOrigins

## File Changes

| File | Action | Description |
|---|---|---|
| `src/recording-capture/adapters/navigation-tracker.ts` | Modify | `Started.url`, `Requested` type, pairing helper; `announced` carries the flag; extract the history reporter (40-line limit) |
| `src/recording-capture/application/ports/browser-launcher.ts` | Modify | Navigation payload flag |
| `src/recording-capture/domain/classify-navigation.ts` | Modify | Input flag, `pageInitiatedSteps`, `hasActedSince` |
| `src/recording-capture/application/session-timeline.ts` | Modify | Passes the flag |
| `src/recording-capture/domain/coalesce-events.ts` | Modify | Same-origin rule |
| `tests/support/session-signals.ts` | Modify | `isPageInitiated` option, default `false` |
| `tests/fixtures/site/auto-post.html` | Create | POST form to `nav-b.html` |
| `README.md` | Modify | "What is captured" navigation list; replay waits paragraph |

## Interfaces / Contracts

```ts
// PageSignal 'navigation' payload and NavigationInput
/** The page asked for this navigation itself: link, form, script, self-reload. */
readonly isPageInitiated: boolean;
```

Order: history moves unchanged; page-initiated `navigate`/`reload` gives `[wait-for-url url]` when `url` differs from `currentUrl` (a `navigate` only) or the user acted since the page's previous navigation, else `[]`; a page-initiated `reload` counts as the same URL even when it lands elsewhere, so it needs the action; otherwise today's rules.

## Testing Strategy

| Layer | File | Cases |
|---|---|---|
| Unit | `tests/unit/recording-capture/classify-navigation.test.ts` | Other URL at 2.5 s and 10 s; same URL and reload with/without action; flag ignored for push, replace, traverse, unknown; flag off unchanged |
| Unit | `tests/unit/recording-capture/session-timeline.test.ts` | Flag passed; dropped reload resets the window; owner chain |
| Unit | `tests/unit/recording-capture/coalesce-events.test.ts` | Same-origin merge (existing case to absolute URLs); cross-origin and unparseable kept |
| Unit | `tests/unit/script-library/derive-certificate-origins.test.ts` | Per-origin chain gives three origins in order |
| Adapter | `tests/unit/recording-capture/navigation-tracker.test.ts` (FakeCdp) | Pairs; 302 commit; no request; `newTab`; child frame; URL mismatch; cancelled then `goto`; consumed once |
| Integration | `tests/integration/recording-capture/page-initiated-navigation.test.ts` (new) | `useSessionRig`, headless: POST 2 s later, redirect 3 s later, self-reload, link click, `page.goto`, `page.reload`; signals folded through `applySignal` |

Determinism: advance the fake clock, then trigger the page's own navigation with `page.evaluate` (no input event).

## Threat Matrix

N/A: no routing, shell, subprocess, VCS/PR automation, executable classification or process boundary; one more CDP event, no new command.

## Migration / Rollout

No migration; `schemaVersion` stays 2. PR #22 already bumps 0.3.0. Rollback: revert the commits.

## Open Questions

- [x] Reconciliation task (done in P8): delta specs said "one merged `wait-for-url` step" and "not one step per hop"; reword to "one wait per consecutive same-origin run" and Coalescing to "same page and origin".
- [x] Spike answer (P0): `page.evaluate` navigations do emit the request event, so the integration test triggers them with `page.evaluate`. Original wording: if `page.evaluate` navigations emit no request event, fixtures navigate on their own timers.
