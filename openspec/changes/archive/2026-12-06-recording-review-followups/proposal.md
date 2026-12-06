# Fix recording restart review follow-ups

## Why

The follow-up review found remaining edge cases in replay history, paused navigation, serialized draft writes, restart cleanup, and the recording TUI. A separate CI run also failed on timing-sensitive integration tests on Windows and macOS, so those failures need verification rather than assumption.

## What changes

- Keep replay history aligned when a page-initiated reload is recorded as `wait-for-url` or a live history index is reused.
- Record a post-resume navigation caused by an unrecorded paused action as destination navigation.
- Serialize immediate saves and make final plan cleanup awaitable by every caller.
- Publish restart reset state before saving the empty draft, while keeping the save before renewal.
- Preserve an unchanged dialog view, clarify restart consequences, and keep crash/failure banners within small terminal frames.

No recording schema or event-kind changes are introduced.

## Impact

Replays will not over-traverse after reloads or stale live-index reuse. A paused action that navigates after resume will replay without waiting for a missing trigger. Concurrent saves and cleanup will remain ordered, and restart failures will leave the UI with the replacement reset state rather than stale crash state.
