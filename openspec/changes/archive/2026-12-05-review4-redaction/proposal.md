# Proposal: review 4, run log redaction redesign and CLI hang-up

## Why

Every review pass found a new leak in `clean-log-text.ts` and
`redact-values.ts`, and each was patched in place: blank-then-reduce leaked the
query and credentials, a `://` cover leaked userinfo, quotes, backticks, an
unbalanced `)`. Pass 4 found two more (AC4-1: a typed value that looks like a
URL keeps most of itself, 18,643 of 20,000 fuzzed values; AC4-2: building the
index is quadratic for values that share a prefix and for repeated fills, 13.9 s
and 9.2 s, so a signal during the save loses `run.json`) and a CLI signal gap
(AC4-3: SIGHUP is ignored).

## What changes

- The redaction is redesigned (see `design.md`): typed values are normalized once
  and matched with one linear multi-pattern matcher on the original text; URL
  structure is read from the original text; output is rebuilt so it never copies
  a character a secret covers; a final pass scans the output.
- A named work budget degrades the log to placeholders instead of missing the
  save deadline; unredacted text is never written.
- The CLI handles SIGHUP like SIGTERM: cancel, write `run.json`, exit 129.
- Dead code of the old approach is removed; README and SECURITY.md are aligned.

## Why it is safe by construction

The invariant (no typed value of 4 or more characters, no run of 4 or more of
its characters where it came from the value, no URL with credentials, query or
fragment) is enforced by one rule: an emitted character is a marker or comes
from original text outside every secret range. The only derived text (reduced
URLs) is built from spans no range touches, from spans whose hits were blanked
before reduction, or from an ASCII host that is scanned again. Everything else
becomes a marker.

## Out of scope

`src/tui/**`, `src/composition/certificate-messages.ts`, `src/script-generation/**`.
