# Proposal: Page-initiated navigations

## Intent

Main-frame navigations are classified by time alone: within 1 s of an action or 1.5 s of the previous navigation they become `wait-for-url`, otherwise `goto`; every reload-type navigation becomes `reload`. In a real Cl@ve login recording, a site self-reload became `reload`, and an auto-submitted SAML POST (2.5 s) and a redirect (3.7 s) became `goto`. Replay sends direct GETs plus a reload, the login breaks and the site's WAF rejects it. A spike showed `Page.frameRequestedNavigation` fires for every navigation the page starts (link, form, script, self-reload) and never for browser-started ones (`page.goto`, `page.reload`).

## Scope

### In Scope
- The tracker marks a main-frame navigation as page-initiated when a `currentTab` requested navigation precedes it.
- Page-initiated, different URL: `wait-for-url`, at any delay.
- Page-initiated reload or same-URL navigation: `wait-for-url` when a user action came since the page's previous navigation, otherwise no step.
- No page signal: today's rules, unchanged.

### Out of Scope
- Back/forward traversal, same-document navigations (push, replace, fragment), popup cause (`page-opened`), iframe navigations.
- Old recordings keep their steps (the owner re-records); `schemaVersion` stays 2.
- Coalescing, script generation, replay.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `recording-capture`: Navigation fidelity classifies by initiator; the time windows apply only without a page signal.

## Approach

- `navigation-tracker.ts` pairs the request with the next `frameStartedNavigating` of the main frame and clears it there, so a cancelled or new-tab request never leaks. Page domain only.
- The `navigation` `PageSignal` gains the flag; pure `classify-navigation.ts` applies the rules.
- Replay already awaits a new navigation, same URL included; merged `wait-for-url` steps make the SAML chain wait for its final page.

## Affected Areas

| Area | Impact |
|------|--------|
| `src/recording-capture/adapters/navigation-tracker.ts` | Modified |
| `src/recording-capture/application/ports/browser-launcher.ts`, `session-timeline.ts` | Modified |
| `src/recording-capture/domain/classify-navigation.ts` | Modified |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| A page navigation whose cause was not captured now times out instead of navigating | Med | The failure names the step |
| A top-frame navigation started in an out-of-process iframe sends no event to the page session | Med | Today's rules apply |
| Merged `wait-for-url` hides an intermediate origin from certificate-origin derivation | Low | `certificateRequests` keeps origins that asked; design checks |

## Rollback Plan

Revert this change's commits before PR #22 merges; recordings keep the same step kinds.

## Dependencies

- PR #22 moves `package.json` from 0.2.0 to 0.3.0 (unreleased); this fix ships in 0.3.0 without another bump.

## Success Criteria

- [ ] Headless fixture: a form auto-submitted after 2 s and a redirect after 3 s record `wait-for-url`; a script self-reload without an action records nothing.
- [ ] `page.goto` and `page.reload` still record `goto` and `reload`.
- [ ] Quality gate, coverage and build pass.

## Proposal question round

Assumptions for the owner (auto mode, not asked directly):
1. A page reload after a user action becomes `wait-for-url`, so replay waits for it.
2. Same-document navigations stay time-based in this change.
3. Old recordings get no warning or migration.
