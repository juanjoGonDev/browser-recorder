# Fix recording review regressions

## Why

An audit of the review-response commits on the restart and pause work
found three regressions and a few rule violations:

- Chromium commits `location.replace` as a new entry ID at the same
  history index. The replay history appended a position for it, so a
  later Back recorded one `go-back` too many and replay overshot.
- Navigation readers lived in a process-wide registry of weak
  references. After a restart, a resume could wait on reads of the
  closed browser, and nothing kept a wired page's reader registered.
- Every first navigation of an action-opened popup counted as its
  opening, so `about:blank` followed by the real page lost its
  `wait-for-url`.
- Unnamed row counts and a duplicated crash-notice check in the
  recording screen, a duplicated passive-signal check, two different
  predicates with one name, an optional port method every adapter
  implements, a capture that reported the end before storing it, a test
  that asserted the unclipped body, and a spec sentence that called the
  restarted managed profile fresh.

## What changes

- A non-traversal navigation at the unchanged history index is a
  replacement for replay-history bookkeeping, for waited and unrecorded
  navigations alike.
- Each browser session owns the set of navigation readers its pages
  register, and a resume drains that set only.
- Only a navigation to the URL a tab opened with repeats its
  `page-opened`, as before the pause and restart work.
- Name the recording-screen row budgets, share the crash-notice and
  passive-signal checks, rename the timeline-level trigger predicate,
  require `flushPendingSignals`, store the ended timeline first, assert
  the clipped frame, and align the restart requirement with "Restart
  respects profile mode".
- Review round 1: resume ignores a running capture, a stop cancels
  pending restart work, replay positions skip pushes a paused click
  explains and keep unread pushes, bound action popups seed their
  history and close last, and stale hovers drop on every path.

No spec delta: the behavior restored is the one the specs already
describe. No recording schema or event-kind changes.

## Out of scope

A history read still pending when the resume drain deadline expires is
still recorded after resume as an ordinary navigation. Dropping it would
lose a URL change that the resume reconciliation never saw, and the
spec requires late reports to keep their receipt-time context.
