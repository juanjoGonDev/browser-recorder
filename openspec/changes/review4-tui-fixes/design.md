# Design notes: review4-tui-fixes

Round 4 decisions (rounds 1 to 3 are recorded in `apply-progress.md`).

- **Notice drawn.** The render layer decides what is drawn, so the Library
  view reports `isNoticeDrawn` (from the blocks `fitBody` kept, found by a
  `tag`). The composition injects `isNoticeDrawn(state, size)` into the
  session next to `renderFrame`; after each draw the session dispatches
  `library-notice-drawn`, which sets `LibraryScreen.isNoticeDrawn`. The
  controller closes a notice on a key only when that flag is set. A new or
  cleared notice resets the flag.
- **Failed listing.** `library-listing-failed` sets the error and
  `LibraryScreen.isListingFailed`; `library-loaded` clears it. The empty body
  omits the empty-state message and hint while it is set. Both fields are
  optional (absent means false) so existing fixtures stay valid.
- **Delete label.** The Certificates delete question cuts the label by
  display width (`clip`), as the Library delete line does.
- **Rename field.** The prompt is laid out by one shared helper: the position
  gives way first, then the value start is cut with a leading `…`; the
  cursor is the last cell.

## Round 5 decisions

- **Pending notice.** `AppState.pendingCertificateNotice` holds a notice that
  no frame drew when the screen leaves the Library by any action. The reducer
  wrapper `carryNotice` sets it on leaving and seeds the next Library screen
  with it (not drawn yet), then clears it. A key still closes a notice only
  after a frame drew it.
- **Delete label forms.** The Certificates delete question has two ranked
  forms: the whole label wrapped, then the label cut to one row with no space
  before `…`. `fitBody` falls back to the cut form only when rows run out.
- **Rename window.** With the cursor left of the end, the window starts one
  character before the cursor, so the character Backspace deletes is visible.
