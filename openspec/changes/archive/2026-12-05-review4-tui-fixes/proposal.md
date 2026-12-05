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
- No new interaction: nothing scrolls and no key is added. A key that follows a
  drawn notice closes it and acts, because the selected row, which Enter acts
  on, is always visible in browse mode. A notice that no frame has drawn is
  kept, even across a key that leaves the Library, until a frame draws it; a
  failed listing shows its error instead of "No recordings yet.".
- Round 3 replaces the case-by-case fixes with layout invariants that hold for
  every fitted body at every size from 40x10 up: the target of the next key is
  visible, the required blocks never overflow (an error is cut after its first
  rows with a visible `…`), the notice shrinks through ranked forms that
  `fitBody` chooses, and no content is dropped that the frame could show. A
  seeded property test checks them on real Library and Certificates frames.
