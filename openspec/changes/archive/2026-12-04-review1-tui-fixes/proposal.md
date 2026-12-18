# Proposal: review 1 TUI fixes (area D)

## Why

Self-review pass 1 of the certificate vault pull request found 14 minor issues
in the TUI, the browser picker docs and the top-level docs. This change fixes
them without changing the vault design.

## Scope

- Code (strict TDD): D1, D2, D3, D4, D5, D6, D14.
- Tests: D12 (assertions that can never fail).
- Docs: D7, D8, D9, D10, D11 (README.md and SECURITY.md paragraphs only).
- D13 is a decision, not a change.

## Decisions

- D10: the docs are corrected rather than the code. Clearing the password on an
  empty-path Enter is a behaviour change with no user benefit: the password is
  never rendered and is dropped on Esc, success or leaving the screen.
- D11: README wording only; the prelude code is not touched.

## D13: version

`package.json` is NOT changed. Raising `engines.node` to `>=22.19.0` is
breaking under a strict reading of AGENTS.md "Versioning" (no 0.x carve-out).
Keeping 0.3.0 is the owner's decision and must be confirmed before release,
together with a `BREAKING CHANGE:` note or a documented 0.x rule.

## Out of scope

Run-log redaction, relaunch wiring and trust documentation (other fix branches).
