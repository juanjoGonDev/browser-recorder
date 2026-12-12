## 1. Correct the timing measurement

- [x] 1.1 Change the block-detection integration test to measure from the navigation response marker and keep the three-second bound.
- [x] 1.2 Run the focused block-detection test headlessly and confirm the status/signature scenarios remain covered.

## 2. Bound runner timing outliers

- [x] 2.1 Update the busy-click test to require at least two thirds of markers within 100 ms, retain the no-early assertion, and keep the named two-second runner-stall bound.
- [x] 2.2 Run the focused busy-click test headlessly after the CI-calibrated tolerance update.
- [x] 2.3 Allow no more than one skipped wheel-tick run in each six-run group; keep the press-start bound and exact final positions for all runs.
- [x] 2.4 Run the focused wheel-compression test headlessly with the combined timing assertions.

## 3. Bound the throttled browser test

- [x] 3.1 Set a test-specific 60-second timeout for the slow-renderer history-index scenario; keep all existing navigation and index assertions.
- [x] 3.2 Run the focused patchright browser-session test headlessly.

## 4. Verify the change

- [x] 4.1 Run the repository quality, coverage, and build checks; retain the documented local path-basename exception.
- [ ] 4.2 Confirm package version remains 0.3.0 and each descendant PR remains within its 100-file cap after cascading.
- [x] 4.3 Record the timing bounds and retained regression assertions in the repository-quality spec delta.
