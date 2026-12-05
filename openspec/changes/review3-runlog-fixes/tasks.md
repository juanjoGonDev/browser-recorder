# Tasks: Self-review pass 3, run log and process fixes

- [x] C3-1: take a whole URL in free text, wrapper punctuation trimmed (RED first).
- [x] C3-2: redact typed values with no length limit, once per run log (RED first).
- [x] C3-3: test that a signal waits for the replay's log.
- [x] D3-4: handle SIGHUP like SIGTERM (exit 129) and fix the README sentence.
- [x] A3-2: drop inspector env variables in any letter case (RED first).
- [x] A3-3: test the forced kill destroying the pipes.
- [x] A3-1: align docs, code comment and spec with the real path-parameter rule.
- [x] V3-1: trim only wrapper punctuation from a URL in free text, so an unbalanced `)` never cuts the query, fragment or credentials from the reduced span (RED first, property-style test).
- [x] V3-2: fold the long s and the final sigma like the old regex while keeping text length, and pin it with the `İ` test (RED first).
- [x] V3-3: restore the scenario "Quit during a replay" in the delta of "Run written before the process exits".
