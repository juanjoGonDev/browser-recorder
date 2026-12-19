# Proposal: self-review pass 1 fixes (run log, composition, CLI, library)

## Intent

Fix the findings of self-review pass 1, area C, for PR #22: a lost `run.json`
when the TUI quits during a replay, two gaps in typed-value blanking, unblanked
URLs in `run.json`, tests that could reach the real keystore, an unsafe
OpenSSL relaunch and a SECURITY.md gap about certificate origins.

## Scope

- `withRunLog` makes `cancel` wait for the log write.
- Typed-value blanking handles multi-line values and values containing `://`,
  and also covers navigation, request and block URLs.
- Tests can no longer wire the real OS keystore.
- The TUI relaunches with `--openssl-legacy-provider` only on OpenSSL 3+.
- SECURITY.md states that saving a recording widens the origin list.

## Specs

Delta on `replay-run-log` (privacy of the log, run written before exit).
