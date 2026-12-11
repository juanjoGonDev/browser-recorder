# Apply progress: ci-portability-fixes

Mode: openspec files. Strict TDD. The change was applied on `fix/ci-portability`
(tasks 0-14) and on `fix/human-input-r7` (tasks 15-19). Nothing here was run
against the full suite: only the touched test files ran, headless, with
`BROWSER_RECORDER_SCRATCH_SWEPT=1` and `BROWSER_RECORDER_HEADLESS=1`; the full
gates are left to CI.

## Honesty note

The RED and GREEN cells of tasks 0-14 come from the progress record kept at the
time (Engram `sdd/ci-portability-fixes/apply-progress`). It had no Safety Net
or Triangulate column. Those two columns for tasks 0-14 are reconstructed from
`git log 948f092..5404ec5` and from the tests each commit touched. A RED cannot
be observed after the fact, so no RED here was rebuilt: where the record has
none, the cell says so.

## TDD cycle evidence

Safety Net: the existing tests of the touched file or area, which passed before
the change. Triangulate: the second case that keeps a hard-coded answer from
passing.

| Task | Commit | Test files | Layer | Safety Net | RED | GREEN | Triangulate | Refactor |
|---|---|---|---|---|---|---|---|---|
| 1 F1 | 5234c10 | `certificate-vault-wiring.test.ts` | Unit | the other wiring tests in that file | a scratch path with a backslash under platform `linux` gives `expected false to be true` | the test hands the path quoted and asserts the inspector ran | a host path with a backslash and a plain one | none |
| 2 F2 | 6bc8eb5 | `stop-process.test.ts`, `node-process-spawner.test.ts` | Unit + Integration | the existing spawner tests | `stopProcess` unit tests (must not return while the killed process is still in the process table) | teardown waits for the grandchild, then `removeDir` retries | a process that dies at once and one that is still listed | none |
| 3 F3/F4 | 7a748ef, 96de4b4 | `wheel-prelude-slow-host.test.ts`, `wheel-prelude-deadline.test.ts`, `generated-script-wheel-compressed.test.ts`, `generated-script-wheel-ticks.test.ts` | Unit + Integration | the wheel unit files and the fixture server test | slow read (120 ms) and late approach end (25 ms) sent 0 ticks; `pageDelayMs` 200 reproduced the Windows 0 of 6 | `WHEEL_APPROACH_LATE_MS` 25 and `WHEEL_APPROACH_PLAN_MS` 5 replace `WHEEL_APPROACH_READ_MS`; the visible area is read once; windows open at a key press | slow read and late end tested apart; compressed and uncompressed wheel | the read moved out of the fit |
| 4 F5 | dbafeac | `human-input-plain-drag.test.ts`, `input-prelude.test.ts`, `pointer-prelude.test.ts` | Unit + Integration | the drag unit tests and the plain-drag file | slow drop (500 ms) plus an unbounded rest added +52 ms | the rest is bounded by the next offset minus `CARRY_END_MARGIN_MS` | drop zone removed and kept | none |
| 5 F6 | 4cd1167 | `human-input-vanishing-target.test.ts`, `wheel-probe.test.ts`, wheel rig | Unit + Integration | the wheel unit files and the probe file | a goal tick applied 100 ms late failed 2 of 3 with `dispatchEvent: Timeout 2000ms`; the unit rig with a late last tick failed | probe `canWheelTargetMoveOn(type, toward)`; `outcome.landingAt`; `finish` treats a landing like a reached position, with a short lookup | list in the page and short of the point, list removed, list at the end of its extent (strict `scrollTo` stays) | none |
| 6 F7 | e195dbd | `human-input-wheel-typing.test.ts` | Integration | the wheel-typing file | the old test with a 60 ms `mousemove` handler failed `expected 0 to be greater than 0` | the block fires once the field holds 3 characters, in both modes | recorded and human mode | none |
| 7 A5-1 | f5b8563 | `node-x509-certificate-inspector.test.ts` | Integration | the 8 existing inspector tests | DER plus trailing bytes, DER plus DER and PEM plus PEM returned a certificate | `isWhole`: exact DER, or a single PEM block with whitespace only, as text or bytes | three malformed shapes, plus PEM as text and as bytes | none |
| 8 A5-2 | 676979d | `certificate-assignment.test.ts`, `parse-certificate-assignment.test.ts`, `library-service-assign-certificate.test.ts` | Unit | the origin tests of those files | a wildcard was accepted by `normalizeOrigin`, `parseOriginsText`, load and assign | a host with `*` gives `invalid-origin` | wildcard first label and inside the host, in all four entry points | none |
| 9 A5-3 | 5404ec5 | `aia-server.test.ts` | Integration | the AIA test server tests | a held port: the helper ignored it, no wait | the bind retries `EADDRINUSE` up to 60 s, then fails naming the port and the cause | held then released, and held for good | none |
| 10 D11 | accbf8c | none (docs) | Docs | n/a | n/a | the design text names the approach reserve as it is | n/a | none |
| 11 S14 | 96de4b4 | `generated-script-wheel-compressed.test.ts` | Integration | the file | n/a (title only) | the title says what the test asserts | n/a | none |
| 12 S15 | 0cd7d5a | `wheel-prelude.test.ts`, `wheel-prelude-settle.test.ts` | Unit | the tests before the split | n/a (move only) | the same tests over two files | n/a | split |
| 13 S16 | a42ee10 | `human-input-wheel-typing.test.ts` | Integration | the file | n/a (the poll was only tightened) | one read after the late-tick wait; 36 of 36 first reads were already at the goal | n/a | none |
| 14 S20 | dbafeac | see task 4 | | | | | | |
| 15 W1 | 4c5fe8a | `wheel-prelude-finish.test.ts`, `wheel-rig.ts` | Unit | the 5 `wheel-prelude` files: 103 passed in the RED run | the last tick lands and the page removes the list before the late-tick question; with the question answered no, the strict `scrollTo` ran (`expected [...] to not include 'scrollTo'`) | `isLanding` also counts a removed target last seen at the expected point | a removed target last seen short of the goal still runs the strict `scrollTo` | none |
| 16 W2 | this file | none (docs) | Docs | n/a | n/a | this table | n/a | none |
| 17 S1 | 961729f | `node-x509-certificate-inspector.test.ts` | Integration | 12 existing tests | 4 of 4 new failed (text before the block, bag attributes, BOM as text, BOM as bytes) | `singlePemBlock` ignores what precedes the block; `fromPem` parses only the block | two certificates and trailing text after bag attributes, and text with no certificate, all still null | `fromDer`, `fromPem`, `fromBytes` split out |
| 18 S2 | 4d16e41 | `certificate-picker.test.ts`, `certificate-assignment.test.ts` | Unit | 26 existing tests | 3 of 29 failed (wildcard answered `invalid-origin`, TUI said "not a valid URL") | new `wildcard-origin` error and its TUI message | wildcard at the first label and inside the host, after a valid origin | none |
| 19 S3 | d7342ef | none (docs) | Docs | n/a | n/a | decision 22 records the next-offset bound of the plain-drag rest | n/a | none |
| 20 R3-1 | a50feb7 | `pointer-prelude.test.ts` | Unit | the 3 pointer unit files: 69 passed | glide below the floor with `canJump` sent no move (`expected [] to have a length of 1`) | `glide` takes `canJump`; `jump` sends one move to the planned target; `travel` split out | default answers null, failing jump answers null and forgets the pointer, a window that holds the floor still paths | `travel` extracted for the complexity limit |
| 21 R3-2 | 8aef532 | `wheel-prelude-slow-runner.test.ts`, `wheel-prelude.test.ts`, `wheel-rig.ts` | Unit | the 7 wheel unit files: 103 passed | 5 of 6 new failed: planning of 20 and 45 ms sent 0 ticks, the tight window sent 0 ticks and no jump, the sweep had silent windows, measured late end compressed the ticks 7 ms | `prepare` times its calls (`callMs`); late end is `LATE + callMs`; the approach glides with `canJump`; a window that holds the ticks but not the approach jumps | two planning costs, a sweep of 200-700 ms, a window below the ticks (still nothing), slow read | `fitWithApproach` split out; one old test (read of 3x) raised to 5x because a 3x read now still wheels |
| 22 R3-3 | 8aef532 | `generated-script-wheel-compressed.test.ts` | Integration | the file | n/a | 20 of 20 file runs (2 tests x 6 replays each) passed with 40 busy loops on 10 cores; the 9 other wheel integration files passed | n/a | none |
| 23 R3-4 | 8aef532 | none (docs) | Docs | n/a | n/a | decision 11, the constants table, this change's design | n/a | none |
| 24 R3-5 | da54fbd | `typing-prelude.test.ts` | Unit | the 44 typing unit tests | the last key's call failing because the page left made the closing step wait for the read (1 s) and the strict fill (`not found`) | `pressOne` counts the last key as typed when the page is closed or the field is gone | an earlier key failing with the page gone still fails; the last key failing with the field present still fills | none |
| 25 R3-6 | 928f249 | `redaction-budget.test.ts`, `redaction-budget-order.test.ts` | Unit | the 15 existing tests of the file | mutation: building the redactor before the budget check fails both new order tests | work proofs and call-order spies replace every wall-clock bound of the file | line breaks and one long value; a within-budget run does call both once | `timed` removed |

## Notes

- Round 3, wheel (task 21): root cause. A compressed window leaves the approach `MOVE_FLOOR_MS + WHEEL_APPROACH_PLAN_MS` = 65 ms, and `glide` answered null when what was left at its own clock read was under `MOVE_FLOOR_MS`, so 5 ms of planning on a cold CPU left the wheel with no tick and no pointer move. Measured on this Mac the approach budget was 68 to 95 ms. The 900 ms window of the test is natural-plan (635 ms of ticks) only on a fast prepare; any slower prepare moves it to that 5 ms margin.
- Round 3, wheel: the failure could not be reproduced by luck here (CPU contention of 24 to 60 busy loops never failed before the fix); a skewed `performance.now` only ate the window. The deterministic evidence is the rig: `glidePlanMs` charges planning before the glide compares with the floor.
- Round 3, task 24: the CI failure (macOS, 7.6 s against 4 s, so the 3000 ms strict fill timed out) was not reproduced either (8 of 8 under 60 busy loops pass, before the fix). The diagnosis is by reading: a failing call of the last key (the page leaves while the key is pressed) left `hasTypedAll` false, so `finish` waited for the read and ran the strict fill against the page that no longer holds the field. The unit RED shows exactly that sequence. Stated as the most likely cause, not a proven one.
- Round 3, task 25: the 1000 ms linear-time guards of `multi-pattern-matcher`, `url-spans` and `gram-index` are left as they are. A growth ratio of two sizes was tried as a replacement and is worse (ratios of 10 to 35 on `url-spans`, a 20 s run at 4x the size of `gram-index`); a deterministic proof needs a counter inside those modules, which is a product change out of scope here. `script-prelude.test.ts` "does not wait before a follow-up step in human mode" (`< 40` ms) failed once under a load average of 100: the same weakness, not fixed in this round.

- The settle's reads can run until the deadline (the limit is checked before the sleep), so a tick that lands between the deadline minus 25 ms and the offset is missed. "Still connected" alone is too loose: a list stopped at the end of its extent would count as landing, so the live room check stays.
- W1 closes the residual race: between the settle's last read and the late-tick question the tick may land and the page may remove the list. The question then answers no, but the last position seen is the goal. `isLanding` reads that position once more only when the question answered no.
- S4 (`WHEEL_APPROACH_LATE_MS` tuned for CI) is out of scope and stays.
