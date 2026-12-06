# Design: recording review follow-ups

## Frozen contracts

- Recording event kinds and `schemaVersion` stay unchanged.
- An empty restart snapshot is saved before launch-target renewal.
- Confirmation and failure banners outrank a crash notice when rows conflict.
- Existing requested-browser choice and fresh-profile behavior remain unchanged.
- Tests and coverage thresholds stay unchanged; worker concurrency is the only CI reliability setting adjusted.

## Decisions

1. Replay history maps each live entry to its newest replay position. `goto` creates a replay entry; a waited same-entry replacement and a reload do not. During a pause, track replacements and discarded forward entries independently of URL equality. Resume invalidates stale live-index mappings and reconciles a changed branch even when its final URL matches the pre-pause URL. An action-opened page records its first live entry when its opening navigation arrives; a user-opened page remains blank in replay.
2. Paused DOM actions stay unrecorded, but their possible-navigation context survives other actions until navigation or page close. On resume, preserve a mapped native Back/Forward traversal and a browser-started reload. Use destination navigation for an omitted paused trigger when replay cannot represent the live traversal; keep a recent recorded action's `wait-for-url` attribution.
3. A renewed launch plan returns its target and warnings. The recording publishes the renewed warnings so the TUI replaces stale copy warnings after restart. A dialog response retains the browser and capture identities across its await and is ignored if the run ended or either identity changed.
4. Every `saveNow()` write extends the queue tail and returns its own failure; the internal tail recovers so later writes can proceed. `idle()` waits for all writes.
5. Final launch-plan release keeps one shared promise so overlapping cleanup callers all wait for the same profile removal. The recording run awaits final plan cleanup before publishing that it ended; the composition stop/discard hooks still await the same cleanup (and restore server trust).
6. Restart publishes the fresh capture reset before awaiting the empty-draft save. The save still precedes renewal, and a failed save therefore cannot leave the old crash notice published.
7. Dialog view identity follows the pending source dialog: unrelated updates reuse the same view object, while a genuinely new dialog initializes its default answer. Tests must assert the dialog exists before comparing identities.
8. Crash guidance depends on recording state: recording suggests pause then restart and save; paused suggests restart and save. The compact line follows the same rule. Confirmation/failure retain priority. Frame sizing accounts for the two outer border rows and leaves a visible failure row by yielding the empty placeholder and compacting excess header warnings only when needed.
9. The shared test rig returns a different launch target for each renewal, making forwarding tests detect ignored renewal results. Keep helpers within the repository's 40-line function limit.
10. Use two workers by default (including Linux CI) and one for Windows/macOS CI. Do not change timing tolerances or skip browser tests.
11. Treat CDP `NavigationEntry.id` as the identity of a live history entry; `currentIndex` remains only a position for navigation classification and is never a replay mapping key. When an entry ID cannot be read or matched, record destination navigation rather than risking native traversal. Replay entries retain both live entry ID and URL: a forced `goto` to the current URL rebinds the current entry without appending; different-URL gotos append. Silent History API entry creation advances replay history even when no timeline event is emitted, while same-entry URL replacement updates the current URL only.
12. Paused dialog answers are possible navigation triggers just like paused DOM actions. Each new paused trigger removes that page from the current pause's navigated set so a later navigation remains pending, without discarding earlier branch-reconciliation data. Resume is a separate control from dialog accept/dismiss and leaves the dialog open.
13. Renewal replaces old browser warnings but separately retains the selected certificate caution. While restart is pending, warning compaction must reserve a banner row for progress; failed-restart height budgeting remains unchanged.
14. macOS CI once failed the burst test with two scroll reports at the existing 150 ms quiet window, but a rerun of the same commit passed. Treat the single failure as transient; keep the quiet window and one-event integration assertion unchanged unless the failure repeats.

## Verification

Add behavior tests first and confirm each new regression test fails for the expected reason. Fix one behavior group at a time. Run focused capture/composition/TUI and scroll integration suites, then `pnpm quality`, `pnpm test:coverage`, and `pnpm build`. Verify the final PR path count remains at most 100, restore the change to its archived OpenSpec path, push without force, and request one full CodeRabbit review only after the account's one-hour cooldown.
