# Design: recording review follow-ups

## Frozen contracts

- Recording event kinds and `schemaVersion` stay unchanged.
- An empty restart snapshot is saved before launch-target renewal.
- Confirmation and failure banners outrank a crash notice when rows conflict.
- Existing requested-browser choice and profile-mode behavior remain unchanged: managed profiles persist across restarts, copied real profiles are copied again, and ephemeral profiles are fresh.
- Tests and coverage thresholds stay unchanged; worker concurrency is the only CI reliability setting adjusted.

## Decisions

1. Replay history maps each live entry to its newest replay position. `goto` creates a replay entry; a waited same-entry replacement and a reload do not. During a pause, track replacements and discarded forward entries independently of URL equality. Resume invalidates stale live-index mappings and reconciles a changed branch even when its final URL matches the pre-pause URL. An action-opened page records its first live entry when its opening navigation arrives; a user-opened page remains blank in replay.
2. Paused DOM actions stay unrecorded, but their possible-navigation context survives unrelated recorded actions and unrelated native Back/Forward traversals until a navigation handles the trigger or the page closes. A recent unrelated action must not mask a pending paused trigger. Page-initiated same-URL reloads can fulfill a paused trigger; browser-started reloads remain native. When no paused trigger is pending, keep the existing recent-action `wait-for-url` attribution.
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
15. Rebinding the current replay position to a stable live-entry ID clears that ID from every other position. Native traversal lookup must never return a stale duplicate mapping.
16. Page reconciliation carries the recorded opening cause for pages opened by an action. A popup opened by a previously recorded click while paused must replay as that click's popup; an untriggered user-opened page still starts blank.
17. Pause gating uses a signal's receipt time, not its later delivery time. A DOM action received during a pause remains omitted if locator/frame work delivers it after resume, but still leaves the navigation trigger pending. Actions received after resume remain recordable.
18. Restart publishes an empty in-memory reset before saving it and does not renew after a failed reset save. The last successful persisted draft remains intact on disk when the sink rejects the empty write; documentation distinguishes persisted state from the live reset. Never delete the old draft to simulate a successful save.
19. Restart confirmation keeps at least one visible row when warning rows would otherwise overflow; retain all warning rows when the confirmation already fits.
20. The unchanged-page resume test seeds a recorded event and asserts the exact event remains, rather than expecting an empty list from an empty setup.
21. A history snapshot taken after a navigation commit is usable only when it can be tied to that report. If a later commit races the read, both the index and stable ID are unknown so replay falls back to the destination.
22. Receipt time, not queue-delivery time, determines whether every page signal belongs before, during, or after a pause. Completed pause durations after a signal's receipt are removed when deriving its active-time offset.
23. A paused trigger is consumed only by a navigation that can fulfill it. Browser-started reloads, native traversals, and independent same-URL History API entries preserve it; the new live history entry is still tracked.
24. Popup cause is attributed to a recent recorded action on its opener, never to a stale action in another page or an unrecorded paused action. Reconciliation must not add a `goto` that replaces an action-opened popup's POST result; it adds one only for a later independent URL change.
25. `wait-for-url` keeps its normalized event URL for replay matching, while replay-history entries store the actual live page URL including path parameters.
26. Paused restart remains reachable while a dialog is pending: `r` for non-prompt dialogs and `Ctrl+R` for prompts. Save/discard shortcuts remain disabled while any dialog is pending and this exception is documented.
27. A crash notice reserves at least one visible bounded row after dialog lines and warning compaction; the frame-level test checks the final clipped frame, not only the unbounded screen body.
28. The symlink test uses a local target even when the checkout itself is on a UNC path; generic helper behavior must not request a junction for a UNC target.
29. A paused action's omission cause survives resume long enough to suppress a dialog it opens later; dialogs from recorded actions remain recordable. A delayed pre-pause event is published and saved even when it finishes while paused, but tracking-only pause updates are not.
30. Late pre-pause navigation, click, and dialog signals preserve the page-open baseline recorded at pause. A pre-pause page-close may update that baseline to closed so resume emits `page-closed`.
31. Resume gives queued signals and navigation-history reports one shared, absolute one-second drain deadline. If the deadline expires, resume proceeds while later queued work continues with its receipt-time pause and origin context; stop and discard never wait for the drain.
32. Pending resume work is reusable only for the same browser and capture identities. A replacement session must start its own resume, and completion clears only the operation it owns.
33. Replay-history folding receives navigation type separately from the event. An unknown-ID `replace` updates the current entry without moving the cursor; an unknown-ID `push` appends as before.
34. The TUI resume clock uses the actual resume-update time, not the last rendered tick. Restart-error sizing and rendering share one prefix decision: keep the prefix only if the entire prefixed message fits; otherwise show the complete unprefixed message when it fits.
35. Reconcile archived design/task claims with the tested contracts: failed empty-snapshot save leaves the live capture empty but preserves the last successful disk draft, and renewed browser warnings replace initial warnings.

## Verification

Add behavior tests first and confirm each new regression test fails for the expected reason. Fix one behavior group at a time. Run focused capture/composition/TUI and scroll integration suites, then `pnpm quality`, `pnpm test:coverage`, and `pnpm build`. Verify the final PR path count remains at most 100, restore the change to its archived OpenSpec path, push without force, and request one full CodeRabbit review only after the account's one-hour cooldown.
