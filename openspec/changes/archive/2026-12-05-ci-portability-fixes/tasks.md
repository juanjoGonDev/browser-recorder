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
- [x] 3. F3 and F4: a recorded wheel still ticks on a slow host whenever its
      window holds the approach floor and the ticks. RED: a local reproduction
      with the Windows-like condition injected.
- [x] 4. F5: the marker after a plain drag stays within the spec tolerance,
      with the drop zone removed or kept.
- [x] 5. F6: a recorded wheel that reached the position counts as done when
      the page removes the list.
- [x] 6. F7: a block while typing in human mode is checked after a key was
      really typed.

## Phase 1b: handed over by remediation round 6

- [x] 10. D11: the human-input design's decision 11 and its task wording name
      the approach reserve as it is now (`WHEEL_APPROACH_PLAN_MS` and
      `WHEEL_APPROACH_LATE_MS`).
- [x] 11. S14: the wheel-compressed test title says what it asserts
      (since 96de4b4 the test requires every run to tick, as its title says).
- [x] 12. S15: `wheel-prelude.test.ts` is split so that each file's outermost
      `describe` names its module.
- [x] 13. S16: the 1500 ms settled-list poll is justified or tightened (a
      single read after the late-tick wait; the settle test's upper bound came
      back in round 6, 7866718).
- [x] 14. S20: the plain-drag `rest` is bounded by the next step's offset
      (covered by task 4; checked against round 6).

## Phase 2: review pass 5

- [x] 7. A5-1: the server-trust certificate inspector accepts exactly one
      certificate.
- [x] 8. A5-2: a `*` in the host of a certificate assignment origin is
      `invalid-origin`; SECURITY.md line about wildcard origins reworded.
- [x] 9. A5-3: the AIA test server waits for its fixed port while another run
      holds it, then fails naming the cause (the committed leaf names the port,
      so it cannot be an ephemeral one).

## Phase 3: review pass 7 (verify round 2, branch `fix/human-input-r7`)

- [x] 15. W1: a wheel target that is detached when the late-tick question is asked, and whose last seen position equals the expected point, counts as landed (deterministic unit test through a rig seam, no timing luck).
- [x] 16. W2: `apply-progress.md` exists, with a TDD table that has Safety Net and Triangulate columns for tasks 0-14 and these ones.
- [x] 17. S1: the certificate inspector accepts PEM with text outside the BEGIN/END blocks and a leading UTF-8 BOM, and still requires exactly one certificate.
- [x] 18. S2: the TUI says that wildcard hosts are not allowed for a wildcard origin, not "not a valid URL".
- [x] 19. S3: design decision 22 of human-input-simulation records the next-offset bound on the plain-drag rest.
- S4 (`WHEEL_APPROACH_LATE_MS` tuned for CI) stays as it is: out of scope.

## Phase 4: round 3 (PR #22, Windows CI, branch `fix/wheel-ci-win`)

CI run at head e7a8814, job "Test - win": the 900 ms case of
`generated-script-wheel-compressed.test.ts` had one of six runs with no wheel
tick (`[true, true, true, true, false, true]`). S4 of the round-2 verify had
warned that `WHEEL_APPROACH_LATE_MS` was tuned on one machine.

- [x] 20. R3-1: `pointing.glide` takes `canJump`. When the window cannot hold
      the floor of a motion it sends one direct move to the planned target
      instead of answering null; without the option it still answers null.
      RED: a unit test over a window below `MOVE_FLOOR_MS` (and a second one
      for a failing move call, which still answers null).
- [x] 21. R3-2: the wheel approach adapts to the measured cost of the protocol
      calls it has already made (late allowance grows with it) and never
      depends on a 5 ms margin: the approach glides with `canJump`, and a
      window that holds the ticks but not the approach floor jumps to the spot
      instead of sending nothing. RED: deterministic rig tests with a slow
      planning cost and with a slow protocol, both of which sent 0 ticks.
- [x] 22. R3-3: stability evidence: the integration test and the unit files
      pass 10 of 10 under a simulated slow runner (CPU contention and a
      skewed clock); goldens regenerated if the generated code changes.
- [x] 23. R3-4: docs: decision 11 and the constants table of
      `human-input-simulation`, this change's design and apply-progress.
- [x] 24. R3-5 (CI run at head 49438c2, macOS): `human-input-self-submitting-field`
      "page navigates away" failed with `locator.fill: Timeout 3000ms`.
      Find the cause under a loaded runner and fix the real one.
- [x] 25. R3-6 (CI run at head 49438c2, win): `redaction-budget.test.ts`
      "turns down a paste of line breaks before expanding it" measured 345 ms
      against a 300 ms bound. Replace the wall-clock bounds of that file with
      work-unit proofs (the work is within the budget, an over-budget run never
      calls `prepareValues` or `createRedactor`), keep the degraded-result
      assertions. `multi-pattern-matcher`, `url-spans` and `gram-index` keep
      their 1000 ms linear-time guards: see the apply-progress notes.
