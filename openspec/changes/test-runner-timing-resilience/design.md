# Design: timing-resilient integration tests

## Context

The relevant tests run generated scripts or real headless browsers on shared Windows CI runners. Their wall-clock timers include distinct phases: host process scheduling, browser startup/navigation, and the behavior under test. Existing assertions conflate some of these phases.

## Decisions

1. **Anchor block detection to the response.** The runtime emits a navigation response marker before reading the bounded response body and deciding whether it is blocked. Compare the block marker timestamp with that response marker, not the step marker emitted before the navigation starts. Keep a three-second ceiling, matching the runtime body-scan ceiling for signature pages.
2. **Bound isolated click-timing outliers.** Preserve ten replays, the 100 ms majority tolerance, the 20% maximum outlier share, and the no-early assertion. Raise only the hard outlier ceiling to two seconds and name it as a runner-stall allowance; prior multi-second timing regressions remain above that ceiling.
3. **Scope the slow-history timeout.** The scenario intentionally throttles the renderer 30× and performs four navigations. Give only this test a 60-second timeout; do not increase Vitest's global timeout or weaken the history-index assertions.

## Risks

The click test becomes less sensitive to a single isolated delay below two seconds, but remains sensitive to systematic lateness and any delay above two seconds. The block-detection assertion now measures the intended response-to-decision phase. The history test still fails if the browser hangs past its finite timeout.
