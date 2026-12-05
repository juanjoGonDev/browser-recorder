# Proposal: review4-tui-fixes

Pass 4 of the self-review of the certificate vault found six TUI defects, all
about content that is cut or hidden at small terminal sizes.

## Scope

- D4-1: the Certificates list fits its body to the frame; a vault error keeps its
  recovery instruction, and "No certificates yet." is not shown when the listing
  failed.
- D4-2: a failed replay always shows its failure rows; the run-log path is
  shortened at its start, then dropped, before any failure row.
- D4-3: `fitBody` restores smaller blocks after dropping a larger one, and a long
  certificate-request notice is shortened (origins first, advice kept) so the
  Library list stays visible.
- D4-4: the expiring-soon caution keeps the end of its text, where the day count
  is, when it is wider than the screen.
- D4-5: `file-denied` and `file-missing` show the home folder as `~`, and
  `file-denied` leads with the reason.
- D4-6: the Library certificate cell grows with the terminal width, and a cut
  keeps the status and both ends of the label.

## Approach

- Every fix is driven by a failing full-frame test that uses the production
  message functions and realistic data.
- No new interaction: nothing scrolls and no key is added. The notice keeps its
  "any key dismisses it and acts" behaviour because the list is always visible
  while it shows.
