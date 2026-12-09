# Fix recording restart review follow-ups

## Why

The latest review found more replay-history edge cases around same-URL navigation, implicit History API entries, mutable CDP indexes, and paused dialog answers. It also found that renewal can drop the selected-certificate caution, dialogs cannot be resumed around while paused, and restart progress can be crowded out by warnings. macOS CI once reported two scroll events for one wheel burst at the existing 150 ms quiet window, but a rerun of the same head passed; no scroll behavior change is warranted from that single failure.

The next review found additional edge cases in pending paused-navigation triggers, stable-ID rebinding, action-opened popups, delayed queued actions, failed empty-snapshot saves, and restart-confirmation layout. It also found a no-change resume test that could not detect dropped existing events.

## What changes

- Identify live history entries by stable CDP entry ID, track implicit History API entries, and preserve the replay cursor for forced same-URL destinations.
- Retain paused DOM and dialog-answer navigation context; re-arm it after each new paused action while preserving aligned native traversal.
- Preserve the selected-certificate caution when renewed browser warnings replace stale profile warnings.
- Allow resuming without dismissing a pending dialog, and compact warnings during restart so progress remains visible.
- Serialize immediate saves and make final plan cleanup awaitable by every caller.
- Publish restart reset state before saving the empty draft, while keeping the save before renewal.
- Carry fresh-profile warnings through restart, ignore delayed dialog responses from the previous browser, and keep state-specific crash/failure banners visible in small terminal frames.
- Bound local/Linux test workers to two and Windows/macOS CI workers to one, without relaxing timing assertions.
- Keep stable live-entry IDs unique when rebinding; do not consume pending paused triggers for unrelated Back/Forward or recent actions. Preserve page-initiated same-URL reloads that fulfill a paused trigger.
- Preserve the recorded-action cause for popups reconciled after resume. Use signal receipt time so queued clicks received during pause remain omitted after resume.
- Clarify that a failed empty-snapshot `recording.json` write leaves the last successful disk draft intact while the live restarted capture is empty and renewal has not started; do not delete user data to hide a failed write.
- Reserve a row for restart confirmation only when warning volume would otherwise clip it, and strengthen the unchanged-resume regression with seeded events.

Keep the existing scroll quiet window and single-scroll behavior assertion. No recording schema or event-kind changes are introduced.

This follow-up also closes the latest review's verified race and bounded-rendering findings. Managed profiles remain persistent by contract; restart freshness applies to the browser session and to copied/ephemeral profiles, not to deleting managed user data. Keep the existing PR at or below CodeRabbit's 100-file limit.

## Impact

Replays will preserve browser history identity even after Chromium shifts or prunes indexes, and will not wait for omitted paused triggers. Restart will retain the certificate caution while replacing stale browser warnings. A pending dialog remains open when capture resumes. CI will run the same tests and coverage thresholds; the existing scroll debounce and one-event assertion remain unchanged after the macOS rerun passed. No recording schema or event-kind changes are introduced.
