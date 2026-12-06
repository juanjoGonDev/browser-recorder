# Design: recording restart review follow-ups

## Frozen contracts

- Recording event kinds and `schemaVersion` stay unchanged.
- An empty restart snapshot is saved before launch-target renewal.
- Confirmation and failure banners outrank a crash notice when rows conflict.
- Existing requested-browser choice and fresh-profile behavior remain unchanged.

## Decisions

1. Replay history stores the newest replay position for each live history index. Appending a new entry invalidates older mappings that reuse that index, after truncating the replayed forward branch. A page-initiated reload recorded as `wait-for-url` is semantically a reload for history bookkeeping and does not append a position.
2. DOM actions received during a pause remain unrecorded but mark their page as a possible navigation trigger. If that page commits a navigation after resume before another recorded action, record the destination as `goto`; clear the pending trigger on that navigation or the next recorded action.
3. Every `saveNow()` write extends the queue tail and returns its own failure; the internal tail recovers so later writes can proceed. `idle()` waits for all writes.
4. Final launch-plan release keeps one shared promise so overlapping cleanup callers all wait for the same profile removal. The recording run awaits final plan cleanup before publishing that it ended; the composition stop/discard hooks still await the same cleanup (and restore server trust).
5. Restart publishes the fresh capture reset before awaiting the empty-draft save. The save still precedes renewal, and a failed save therefore cannot leave the old crash notice published.
6. Dialog view identity follows the pending source dialog: unrelated updates reuse the same view object, while a genuinely new dialog initializes its default answer.
7. When a crash notice has only one banner row, use a compact notice unless confirmation/failure content takes priority. An empty-timeline placeholder uses a row only when one remains; the full restart prompt states that the same setup is retained.

## Verification

Add behavior tests first and confirm each new regression test fails for the expected reason. Then make the smallest production changes, run the focused capture/composition/TUI suites, and finish with the repository quality, coverage and build gates. Re-run the cross-platform CI-failing timing tests separately to distinguish test flakiness from a product regression.
