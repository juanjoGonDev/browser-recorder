# Fix recording restart review follow-ups

## Why

The latest review found more replay-history edge cases around same-URL navigation, implicit History API entries, mutable CDP indexes, and paused dialog answers. It also found that renewal can drop the selected-certificate caution, dialogs cannot be resumed around while paused, and restart progress can be crowded out by warnings. macOS CI once reported two scroll events for one wheel burst at the existing 150 ms quiet window, but a rerun of the same head passed; no scroll behavior change is warranted from that single failure.

## What changes

- Identify live history entries by stable CDP entry ID, track implicit History API entries, and preserve the replay cursor for forced same-URL destinations.
- Retain paused DOM and dialog-answer navigation context; re-arm it after each new paused action while preserving aligned native traversal.
- Preserve the selected-certificate caution when renewed browser warnings replace stale profile warnings.
- Allow resuming without dismissing a pending dialog, and compact warnings during restart so progress remains visible.
- Serialize immediate saves and make final plan cleanup awaitable by every caller.
- Publish restart reset state before saving the empty draft, while keeping the save before renewal.
- Carry fresh-profile warnings through restart, ignore delayed dialog responses from the previous browser, and keep state-specific crash/failure banners visible in small terminal frames.
- Bound local/Linux test workers to two and Windows/macOS CI workers to one, without relaxing timing assertions.

Keep the existing scroll quiet window and single-scroll behavior assertion. No recording schema or event-kind changes are introduced.

## Impact

Replays will preserve browser history identity even after Chromium shifts or prunes indexes, and will not wait for omitted paused triggers. Restart will retain the certificate caution while replacing stale browser warnings. A pending dialog remains open when capture resumes. CI will run the same tests and coverage thresholds; the existing scroll debounce and one-event assertion remain unchanged after the macOS rerun passed. No recording schema or event-kind changes are introduced.
