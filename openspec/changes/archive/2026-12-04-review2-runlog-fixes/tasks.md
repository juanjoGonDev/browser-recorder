# Tasks

- [x] 1. C2-1: reduce URLs in free text before blanking typed values (RED: typed `https://site.test`, typed `https`, pass-1 cases).
- [x] 2. C2-2: `recordRun` builds its log inside the `try`, encodes lone surrogates safely, warns instead of swallowing, always prunes.
- [x] 3. C2-4: blank the browser path encoding of typed values (`C++ tutorial`, `john doe@x.com`).
- [x] 4. C2-5: a typed value equal to a host label keeps the URL (`https://[redacted].example.test/inbox`).
- [x] 5. C2-7: drop `DEBUG` and `DEBUG_FILE` from the restart env case-insensitively.
- [x] 6. C2-6: one pure helper gates `--openssl-legacy-provider` on OpenSSL 3 for the inspector and certificate replays.
- [x] 7. C2-3: SIGTERM, outside SIGINT and a TUI crash cancel the live replay and wait for its log within the save deadline.
- [x] 8. C2-9: cancel escalates to a forced kill after a deadline.
- [x] 9. C2-8: keystore guard self-test, per-call scanner and a runtime guard that covers the e2e CLI child.
- [x] 10. Spec hygiene: every main spec has a single `## Requirements` section (docs only, separate commit).
- [x] 11. Docs: README and SECURITY describe the path-encoded and host-label blanking, the case-insensitive `DEBUG` removal, and the run log written on quit, signal or crash.
- [x] 12. Privacy: URLs in free text are reduced from their original text before typed values are blanked (any case, raw, percent and path forms), so a value covering `https:` or `://user` cannot keep credentials.
- [x] 13. Delta specs: every MODIFIED header names a requirement of the main specs, with its full block; "Cancel is bounded" is ADDED.
- [x] 14. Docs: reflow the legacy-provider paragraph of the README and record the forced-kill limit in the proposal.
