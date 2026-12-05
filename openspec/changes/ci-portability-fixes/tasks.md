# Tasks: ci-portability-fixes

## Phase 1: CI portability

- [x] 0. Plan: proposal and tasks.
- [x] 1. F1: the legacy-flag wiring test hands its host path quoted, so a
      Windows path reaches the reader verbatim under a POSIX platform, and
      asserts that the inspector ran. RED: a scratch folder whose name holds a
      backslash reproduces `expected false to be true` on macOS.
- [x] 2. F2: the spawner test waits for the killed grandchild to be gone and
      removes its folder with retries. RED: `stopProcess` must not return
      while the killed process is still in the process table.
- [ ] 3. F3 and F4: a recorded wheel still ticks on a slow host whenever its
      window holds the approach floor and the ticks. RED: a local reproduction
      with the Windows-like condition injected.
- [ ] 4. F5: the marker after a plain drag stays within the spec tolerance,
      with the drop zone removed or kept.
- [ ] 5. F6: a recorded wheel that reached the position counts as done when
      the page removes the list.
- [ ] 6. F7: a block while typing in human mode is checked after a key was
      really typed.

## Phase 2: review pass 5

- [ ] 7. A5-1: the server-trust certificate inspector accepts exactly one
      certificate.
- [ ] 8. A5-2: a `*` in the host of a certificate assignment origin is
      `invalid-origin`; SECURITY.md line about wildcard origins reworded.
- [ ] 9. A5-3: the AIA test server binds an ephemeral port.
