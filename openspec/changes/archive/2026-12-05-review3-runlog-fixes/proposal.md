# Proposal: Self-review pass 3, run log and process fixes

## Why

The third self-review of PR #22 found privacy, regression and test-coverage
gaps in the run log, the signal handling, the certificate inspector and the
process spawner.

## What changes

- A URL in free text is taken whole, including `'` and a backtick, so no query,
  fragment or credential after them reaches `run.json` (C3-1).
- Typed-value redaction has no length limit and is built once per run log
  instead of once per string (C3-2).
- Tests prove that a signal waits for the replay's log (C3-3), and that the
  forced kill destroys the pipes (A3-3).
- SIGHUP is handled like SIGTERM, with exit code 129 (D3-4).
- The certificate inspector drops `NODE_OPTIONS`, `DEBUG` and `DEBUG_FILE` in
  any letter case (A3-2).
- The path-parameter rule is documented as what it is: a segment keeps only the
  text before its first `;` (A3-1). The replay-side half belongs to
  `src/script-generation`, which another change owns.

## Out of scope

Anything under `src/tui` and `src/script-generation`.
