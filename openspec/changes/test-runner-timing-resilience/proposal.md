# Timing-resilient integration tests

## Why

Windows CI exposed three timing-sensitive integration-test failures on the same loaded runner: the busy-click test observed isolated 844–1329 ms scheduling delays, the slow-history test reached 29.4 seconds and once exceeded Vitest's 30-second default, and block detection measured 4.43 seconds from the step marker before navigation. These failures either over-attribute runner/navigation time to the behavior under test or use an insufficient per-case timeout.

## What changes

- Measure block-detection response time from the navigation response marker, while retaining the three-second response-to-decision bound that matches the runtime body-scan ceiling.
- Keep the busy-click test's majority-within-100-ms and no-early guarantees; allow only bounded isolated runner stalls up to two seconds, still failing on longer delays.
- Give the deliberately CPU-throttled history-index scenario a finite 60-second timeout without reducing its assertions or skipping it.

No product behavior, global concurrency, browser mode, profile access, or package version changes.
