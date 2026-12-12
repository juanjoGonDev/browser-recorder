# Design: timing-resilient integration tests

## Context

The relevant tests run generated scripts or real headless browsers on shared Windows CI runners. Their wall-clock timers include distinct phases: host process scheduling, browser startup/navigation, and the behavior under test. Existing assertions conflate some of these phases.

## Decisions

1. **Anchor block detection to the response.** The runtime emits a navigation response marker before reading the bounded response body and deciding whether it is blocked. Compare the block marker timestamp with that response marker, not the step marker emitted before the navigation starts. Keep a three-second ceiling, matching the runtime body-scan ceiling for signature pages.
2. **Bound click-timing outliers.** Preserve ten replays, the 100 ms tolerance, and the no-early assertion. Require at least two thirds within tolerance: Windows CI observed 7–9 of 30 markers past tolerance, and the known regression observed 13 of 30. Allow individual stalls up to six seconds because a Windows CI run delayed a marker by 4.597 seconds; a previously observed 8.1-second stall remains above the cap.
3. **Allow one missed compressed-wheel run.** Keep the timing-tests branch's guard that at least three of six press starts land within 150 ms of their recorded offsets. Across all six runs, still require five to emit a wheel tick and every run to reach the exact final position. This allows one host-scheduling outlier without weakening the original regression check, which emitted no ticks in any run.
4. **Scope the slow-history timeout.** The scenario intentionally throttles the renderer 30× and performs four navigations. Give only this test a 60-second timeout; do not increase Vitest's global timeout or weaken the history-index assertions.

## Risks

The click test now allows up to one third of markers to exceed 100 ms, reducing sensitivity to runner load in the 20–33% range; it still fails below two thirds within tolerance, on early markers, or on any marker above six seconds. The compressed-wheel test requires at least three timely press starts, at least five wheel-ticking runs out of six, and exact final positions in all six. The block-detection assertion now measures the intended response-to-decision phase. The history test still fails if the browser hangs past its finite timeout.
