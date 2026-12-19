# Design: recording restart review fixes

## Frozen contracts

- Restart keeps the recording's browser/profile choice and saved metadata.
- `LaunchTargetRenewer.renew()` returns a `RenewedLaunchTarget` containing the launch target and renewed profile warnings. `RecordingRun` publishes those warnings after renewal so the TUI replaces stale warnings; the recording's browser choice remains unchanged.
- Recording event kinds and schema version stay unchanged.

## Decisions

1. If a renewed plan resolves to a different `BrowserChoice`, release that plan and fail renewal. This is smaller and safer than extending the restart port and mutating stored browser metadata mid-run.
2. Track replay-visible entries separately from live browser indexes. Preserve Back/Forward only when replay contains the live destination in the same direction; otherwise record destination `goto` and map that live entry to the new replay entry. When a new entry reuses a non-null live index, invalidate earlier mappings for that index after truncating the forward branch. A page-initiated reload recorded as `wait-for-url` does not add a browser-history entry, so it leaves the replay position unchanged. This covers omitted paused entries while preserving native history commands when the histories remain aligned.
3. `recordingRestarting` remains responsible for clearing the old capture state. `recordingRestarted` only completes restart bookkeeping and resets the clock, preserving events/dialog/crash state already published by the replacement capture.
4. A restart failure gets a `FAILED` header state, not `REC` or `PAUSED`.
5. The full restart confirmation remains preferred when its banner row budget allows it. Under a one-row budget, render a concise confirmation that still names restart, discarded events, and `[y/N]`.
6. Existing tests that need a directory symlink use a junction on Windows. This preserves the path-resolution scenario without requiring elevated symlink privileges and changes no product behavior.
7. The mTLS test server runtime-checks `request.socket instanceof TLSSocket` before reading the client certificate. The HTTPS callback guarantees a TLS socket at runtime, but its shared request type exposes the base socket API; a class assertion neither records nor verifies that invariant.

## Verification

Add behavior tests first and confirm each finding fails for the expected reason. Then make the smallest production changes, run the focused recording-capture/composition/TUI suites, and finish with the repository quality, coverage and build gates.
