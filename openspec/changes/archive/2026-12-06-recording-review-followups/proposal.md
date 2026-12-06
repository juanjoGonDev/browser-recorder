# Fix recording restart review follow-ups

## Why

The next review found more replay-history edge cases around replacement entries, paused branches and action-opened pages. It also exposed stale dialog responses during restart, lost restart warnings, and misleading or clipped crash/failure notices. CI still fails timing-sensitive browser tests on Windows and macOS with four workers.

## What changes

- Keep replay history aligned for `replaceState`, paused history-branch changes, and action-opened pages.
- Retain paused navigation context across unrelated actions while preserving native aligned history traversal and navigation caused by recorded actions.
- Serialize immediate saves and make final plan cleanup awaitable by every caller.
- Publish restart reset state before saving the empty draft, while keeping the save before renewal.
- Carry fresh-profile warnings through restart, ignore delayed dialog responses from the previous browser, and keep state-specific crash/failure banners visible in small terminal frames.
- Bound local/Linux test workers to two and Windows/macOS CI workers to one, without relaxing timing assertions.

No recording schema or event-kind changes are introduced.

## Impact

Replays will preserve the browser history that remains live after a pause and will not wait for an omitted trigger. Restart will update warnings from the renewed profile and discard responses from the replaced browser. CI will run the same tests and coverage thresholds with less concurrent browser load. No recording schema or event-kind changes are introduced.
