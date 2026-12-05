# Tasks: review3-tui-fixes

- [x] 0. Plan: proposal, tasks and delta specs.
- [x] 1. D3-2: `fitBody` drops whole blocks; the focused label is dropped only
      through an explicit `compact` form. RED: unit cases for `fitBody`, plus the
      "Name" (new recording, focus URL, certificate-expired) and "Password"
      (import, focus path, file-denied) frames.
- [x] 2. D3-1: every real vault error fits at 40x10 and 80x10 on both forms with
      any focus. RED: table of real messages x form x focus. Home as `~`, shorter
      legacy message, relaunch notice replaces it, droppable focused label.
- [x] 3. D3-3: delta for the package job matrix and naming; fix the "longest
      error" premise in the tui spec; update README and SECURITY quotes.

## Notes

- Messages were measured with the production `describeVaultFailure` and the real
  relaunch notice in full `renderApp` frames (macOS, Windows and Linux folders, a
  long user name, a 56-character label, a 56-character typed path).
- The legacy-provider text is shared with the script prelude by a test that
  compares both strings, because script-generation may only change that string.
- The relaunch notice was shortened as well: replacing the legacy text was not
  enough, it still needed 7 rows next to a two-line focused field.
- Library list rows are now one block each, so `fitBody` can still shrink the
  list one row at a time.
- [x] V3-4: cut a label over 28 characters inside the TUI legacy-provider message, so an unbroken 60-character label fits at 40x10 (RED first; the shared template is unchanged).
- [x] V3-5: match the Windows home folder case-insensitively in `folderOf` (RED first).
- [x] V3-6: pin the equal-rank tiebreak of `fitBody` (mutation `a.order - b.order` fails).
- [x] V3-7: align the README exit-code list, say that quitting exits with 0, and add the troubleshooting row for the shortened legacy-provider message.
