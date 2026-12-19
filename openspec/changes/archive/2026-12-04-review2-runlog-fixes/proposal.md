# Proposal: review 2 fixes for the run log, composition, CLI and script library

## Why

Self-review pass 2 (area C) of PR #22 found a privacy regression in the run
log redaction order, a log writer that can throw, a cancel path that skips the
log on signals, and several gaps around the OpenSSL gate, the restart
environment, the keystore test guard and the cancel escalation.

## What changes

- Run log redaction reduces URLs before blanking typed values, blanks the
  browser path encodings too, and never turns a whole URL into `[url]`.
- `recordRun` never throws, warns visibly and always prunes.
- A signal or crash during a replay cancels it and waits (bounded) for its log.
- The OpenSSL 3 gate covers every `--openssl-legacy-provider` spawn.
- The restart drops `DEBUG` and `DEBUG_FILE` case-insensitively.
- The keystore guard is a runtime guard plus a self-tested scanner.
- Cancel escalates to a forced kill after a deadline.
- Main specs use one `## Requirements` section.

## Out of scope

`src/script-generation/**`, the README, SECURITY and CONTRIBUTING wording.

## Known limits

- The forced kill (SIGKILL on POSIX, the platform forced kill on Windows) reaches
  only the direct child, not its descendants. This is accepted: Chromium started
  by Patchright exits when its pipe to the script closes, so a killed script
  does not leave an orphaned browser behind.
