```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:6ce1860b4e88afde3acadd583527bd036f7a4eac6f4ff246bbd73c8340ac34b4
verdict: fail
blockers: 2
critical_findings: 2
requirements: 13/15
scenarios: 84/84
test_command: pnpm quality && pnpm test:coverage
test_exit_code: 0
test_output_hash: sha256:92ecb874fb68f42c57232f625f279971b55ef9a8efbb72b7eae84763d206dd7a
build_command: pnpm build
build_exit_code: 0
build_output_hash: sha256:d0adce0fcaca44b2bdd8c0f3b57eed849835e6b6205a3d7c02ee8e9c4bdbf392
```

## Verification Report

**Change**: human-input-simulation (re-verify, round 4, after the fourth remediation)
**Version**: delta specs human-input-simulation (10 requirements, 55 scenarios) and script-generation (5 modified requirements, 29 scenarios): 15 requirements, 84 scenarios, counted from `specs/*/spec.md` at 5ec8c9c. Round 4 changed no spec (`git diff d464903..8a6b374 -- openspec/.../specs` is empty).
**Mode**: Strict TDD (`openspec/config.yaml`: `strict_tdd: true`).
**Candidate**: branch `feat/certificate-vault` at 5ec8c9c (merge of `fix/human-input-r4`, 18 commits `d464903..8a6b374`, with the reviewed run-log, TUI, vault and recording-capture fixes).
**Isolation**: the gates ran in the checkout, which was clean before and after them (`git status --short` empty). The checkout was never edited; the only write to it is this report, left uncommitted. Probes and mutants ran in two scratch worktrees under `/private/tmp/claude-501/s/800133669248/scratchpad/hisv-reverify4/` (`browser-recorder` for probes, `mut/browser-recorder` for mutants; removed at the end), plus one A/B run in the round-3 tree `hisv-reverify3/head` (33aef01). At most two Chromium instances ran at once.
**Machine load**: two other reviewers shared the machine. The load average was 8 to 18 during the gates and the first probe wave and 2 to 4 during the A/B probes. The timing numbers below were measured under that load.
**Evidence revision**: sha256 of the 5ec8c9c commit id, the six gate logs, the mutant tables, every probe result (`results/*.jsonl`), the flake logs and the mutant baseline log. `test_output_hash` covers the first quality log plus the first coverage log.
**Persistence**: the validator is still unavailable (gentle-ai 3.7.0: `unknown command "sdd-verify-validate"`). The report is persisted because the orchestrator asked for it explicitly, as in the previous runs. The envelope counts were checked by hand against the specs.

### Previous runs

- 1dd312a: FAIL, 1 CRITICAL (C1). 1a6c47a: FAIL, 2 CRITICAL (C2, C3). 2da6335: FAIL, 1 CRITICAL (C4).
- 33aef01: FAIL, 1 CRITICAL (C5: a wheel lead held the marker past the tolerance on a page with long tasks), 3 WARNING (W13 to W15), 4 SUGGESTION (S14 to S17).

| Finding | Status at 5ec8c9c |
|---|---|
| C5 | Fixed. 400 scroll markers on the busy-on-wheel page: max +3 ms, 0 over +100. 40 traced replays on the 150-of-200 ms page: max +3 ms (round 3: 25 of 40 late, max +171). Mutants C5a and C5b are caught by `generated-script-busy-wheel.test.ts`. |
| C1 to C4 | Still fixed. C2: 0 of 212 traced ticking runs end off by a tick; 0 of 143 forced races. |
| W13 | Fixed within the documented limit (decision 21). Capture listeners on the document or the target, and bubble listeners: pass. A capture listener registered earlier on the window or the shadow root: strict failure, as documented. |
| W14 | Fixed. Mutants W14a (unit) and W14b (four integration tests) die. |
| W15 | Fixed (test allows the one key in flight). |
| S14 to S17 | Done as listed in tasks 11.4 to 11.6. |
| B1 to B16, A2-1, A2-5 | Behaviourally fixed (details below). B10 introduced the new CRITICAL C6. |

### Completeness

| Metric | Value |
|---|---|
| Tasks total | 72 |
| Tasks complete | 72 |
| Tasks incomplete | 0 |

Phase 11 (11.1 to 11.16) is checked and matches the commits.

### Build & Tests Execution

All gates ran in the checkout with `--maxWorkers=2` (at most two Chromium instances).

| Gate | Exit | Result |
|---|---|---|
| `pnpm quality` run 1 | 0 | typecheck, `lint:strict`, `format:check`, knip, dependency-cruiser (0 violations, 375 and 813 modules), tests: 371 files passed, 2 skipped; 4353 tests passed, 7 skipped; 276.9 s |
| `pnpm quality` run 2 | 0 | same counts, 297.8 s |
| `pnpm test:coverage` run 1 | 0 | same counts, 433.2 s; 98.20% statements, 94.76% branches, 98.37% functions, 99.02% lines |
| `pnpm test:coverage` run 2 | 0 | same counts and coverage, 469.5 s |
| `pnpm build` run 1 and run 2 | 0 and 0 | |

No test failed or retried in the four suite runs. Flakes seen elsewhere (Check 11): two older wall-clock unit tests each failed once inside a mutant run under heavy load. Each passed 20 of 20 runs alone.

### Check 1: C5 on a busy page

| Probe | Runs | Scroll markers | Over +100 ms | Worst |
|---|---|---|---|---|
| Copy of `generated-script-busy-wheel.test.ts` (`busyOnWheelMs=150`, 2 replays x 5 scrolls per run) | 40 runs, 80 replays | 400 | 0 | +3 ms (report click +2) |
| Traced `#deep` 217 px at 1000 ms, 150 ms task every 200 ms | 40 | 40 | 0 | +3 ms (31 leads cut at deadline + 25 ms) |
| Same, `busyOnWheelMs=150` | 20 | 20 | 0 | +3 ms |
| Same page, 80 px goal | 20 | 20 | 0 | +2 ms |
| 60 ms task every 80 ms | 20 | 20 | 0 | +2 ms |
| A/B at 33aef01, same probe as W16 | 15 | 15 | 1 | +184 ms |

- Mutants, in the mutant worktree with the integration file forced:
  - C5a (`within` never races the lead): `generated-script-busy-wheel.test.ts` FAILS, as do four `wheel-prelude-deadline.test.ts` tests.
  - C5b (limit = deadline + 400 ms): the integration test and the same four unit tests FAIL.
  - C5c (the round-3 S10 poll cap): killed by three unit tests; the integration test passes.
- The fix holds. The leftover of a cut lead runs on and lands its findings in its own record (traced: the late tick then lands after the exact `scrollTo` and the read-back puts it right; 32 re-applies in 40 runs, 0 wrong ends).

### Check 2: C2 stays fixed

- Traced generated scripts: 239 runs, 234 exit 0 (the 5 others are the documented W13 limit). 212 runs ticked; 0 of the 207 ticking runs that finished ended off by a tick:
  - idle: 600 ms (36 ticked of 40), 1000 ms (30), 1000 ms with an 80 px goal (20);
  - busy pages: 40, 20, 18 and 19;
  - human mode: 20; listener variants: 9.
- On the busy pages the read-back corrected a tick that landed after the exact scrollTo in 40 runs. A lead was never cut before its first tick returned (0 of 239).
- Forced races (raw wheel, then `finish` forced to read back):

| Case | Races | Off at finish | Off 300 ms later | Re-applies |
|---|---|---|---|---|
| 1 tick | 30 | 0 | 0 | 13 |
| 1 tick, CPU x4 | 30 | 0 | 0 | 15 |
| 3 ticks | 30 | 0 | 0 | 26 |
| 60-of-80 ms busy | 29 | 0 | 0 | 18 |
| 150-of-200 ms busy | 24 | 0 | 0 | 5 |
| Control: bare scrollTo, no finish | 30 | 11 | 14 | - |

The two busy cases hit the probe process's 20 s cap before 30 iterations; that is a harness limit.

### Check 3: idle recorded markers

| Step | Runs | Markers | Lateness |
|---|---|---|---|
| click (`timing4`, input rig) | 5 | 15 | +0..+2 ms |
| fill | 5 | 10 | +0..+2 ms |
| drag | 5 | 5 | +1..+2 ms |
| scroll (window, list, shadow, wheelless, covered) | 5 | 20 | +0..+2 ms; every position exact |
| scroll `#deep`, generated script (600 and 1000 ms, 217 and 80 px) | 90 | 90 | +0..+3 ms |
| click on the shadow page, generated script | 5 | 20 | +0..+3 ms |

### Check 4: W13 and W14

- W13, generated script, `#deep` with page listeners that remove it when it reaches its goal (`vanish4`, both modes):

| Page listener | Result |
|---|---|
| bubble on the target, `held` | pass |
| capture on the document | pass (failed in round 3) |
| capture on the target | pass |
| capture on the window, registered before the probe | strict failure `locator.dispatchEvent: Timeout` (documented limit) |
| capture on the shadow root, registered before the probe (`vcap`, traced) | 5 of 6 runs strict failure (documented limit) |
| element gone before the goal | strict failure, as specified |

- The limit in decision 21 is described honestly and is acceptable:
  - Closing it needs page-world code, which the spec forbids.
  - The failure it leaves is the round-3 behaviour, a strict failure.
  - It needs a page that removes the scrolled element synchronously from a capture listener on the window or on the shadow root, registered before the replay.
- SECURITY.md:63-64 still describes the listener as kept "on the scrolled element" (S1).
- W14: the listener is removed on every path once armed.
  - Mutant W14a (no release without a clear point) dies in two unit tests.
  - W14b (release keeps the listener) dies in four `wheel-probe.test.ts` tests.
  - `human-input-wheel-release.test.ts` counts the arms and releases for a list, a wheelless box and a covered box.
- One gap remains (S2): when `armWheelProbe` succeeds and the first `readWheelPosition` throws, `armTarget` throws before the `try`, so nothing releases. That needs a call that fails right after a successful one, normally a destroyed context, which takes the listener with it.

### Check 5: B1, the typed value on failure paths

The secret probe uses a generated script, a 16-character secret in a password field and a 3 s default timeout, in both modes. It searches stdout, stderr and every evidence file (screenshot and HTML) for four pieces of the secret.

| Path | Output | Leaks |
|---|---|---|
| strict fill on a disabled, readonly or hidden field | `::error 2 "locator.fill: Timeout 3000ms exceeded."` | 0 |
| field removed mid-typing (input and textarea), disabled mid-typing | same | 0 |
| `type=number` | `locator.fill: Error: Cannot type text into input[type=number]` | 0 |
| a later press fails | `::error 3 "locator.press: Timeout…"` | 0 |
| a later scroll fails | `::error 3 "locator.dispatchEvent: Timeout…"` | 0 |
| block page while typing | `::block` then `::error … Blocked by F5 …` | 0 |

That is 22 runs with 0 leaks in stdout, stderr and 44 evidence files.

- With `DEBUG=pw:api` set by the user, Patchright logs every key (`elementHandle.type("Z")`, `("q")`, …) on stderr. That is outside the runtime's own output and the same class as the plain `fill` call log before this change (S3).
- `replay-runner.ts:85` blanks `DEBUG` only for a certificate replay.

### Check 6: B2, line breaks

Generated script, both modes, on a page with a chat textarea (sends on a plain Enter), a textarea in a form, a contenteditable and a single-line input in a form:

| Field | Value | Result |
|---|---|---|
| chat textarea | `line one\nline two`, `a\r\nb\rc`, `x\n\ny` | Shift+Enter only (1, 2 and 2 times), 0 sends, value exact with CR and CRLF folded to `\n` |
| textarea in a form | `p1\np2` | 0 submits, exact |
| contenteditable | `c1\nc2` | 0 sends, exact |
| single-line input in a form | `s1\ns2` | 1 submit: Shift+Enter still submits implicitly (S4). A recorded input value cannot hold a line break, so a real recording does not reach this. |

The committed test covers the textarea only. The contenteditable case rests on this probe (S5).

### Check 7: B3 to B8, A2-1, A2-5

| Item | Evidence | Status |
|---|---|---|
| B3 | Page 2500 px in a 2000 ms or 4000 ms window: 17 and 15 wheel events, exact, marker +1 ms. List 1400 px in 2500 ms: 14 events, exact. In 800 to 1200 ms windows the compressed gaps fall under `WHEEL_TICK_FLOOR_MS` and the plain scrollTo runs, as decision 15 says. Mutants B3a, B3b killed; B3c (no refit after the approach) survives (S6). | Fixed |
| B4 | 80, 150 and 180 px wheel with 1 or 2 ticks in both modes and end exact. B4a, B4b killed. | Fixed |
| B5 | B5a, B5b (unit) and B5c (`wheel-probe.test.ts`) killed. | Fixed |
| B6 | Compressed fill of 41 characters in 2000, 3000, 4500 and 9000 ms windows: 41 keydowns, exact value, marker +1 ms. B6a, B6b killed. | Fixed |
| B7 | Missing field, default timeout 2000 ms: recorded fails in 3008 ms (1 s bounded read + strict fill; a plain fill takes 2002 ms); human 5014 ms. A field that appears at 2.5 s is filled (2854 ms). B7a killed. | Fixed |
| B8 | B8a killed. Code arms right before the clear (`typing-prelude.ts:69`); decision 2 says after the clear (S7). | Fixed |
| A2-1 | page1 navigates by itself at 1200 ms, a click on page2 replays at 1500 ms, then the wait for page1: passes in both modes. The same hop before an action on page1 itself still times out ("Earlier navigation never satisfies"). A21a to A21d killed. | Fixed |
| A2-5 | Recorded `nav-b.html;jsessionid=OLD`, replay reaches `;jsessionid=NEW`, no parameter, or a parameter not in the recording: all pass in both modes. A25a, A25b killed. | Fixed (path parameters only; other hop differences stay as specified) |
| B9, B10, B11, B14, B16 | B9a, B10a to B10c, B11a, B14a, B16a, B16b killed. B10's new `rest` after a plain `dragTo` causes C6. | Fixed, with C6 |

### Check 8: B15 and the generated script limits

- `prelude-limits.test.ts` parses `goldens/basic.mjs` with the TypeScript parser. It fails any function over 40 lines or 3 parameters unless its name matches `^(create[A-Z]\w*|armWheelProbe|check)$`, and it has a positive control.
- An independent count on the same golden finds only these over the limits: the `create*` factories, `armWheelProbe` (87 lines) and block `check` (4 parameters). The largest factories are `createWheeling` (222 lines) and `createRuntime` (212).
- The certificate prelude, absent from `basic`, has no function over the limits.
- Mutants B15a (4 parameters), B15b (42 lines) and B15c (a `createish` name) are killed.
- Decision 17's exceptions are reasonable. Name-based exemption would let a long new function named `createX` through (S8).
- Goldens: the only body change across the five goldens is `page: pageN` in the `rt.at` options (A2-1); the rest is prelude text.

### Check 10: mutation testing of the round-4 changes

44 mutants were run in the mutant worktree. Each runs the script-generation unit suite first; byte-golden failures do not count. Unit survivors then run their named integration files.

| Result | Count | Mutants |
|---|---|---|
| Killed by unit tests | 36 | C5a, C5b, C5c, C5f, W14a, B1a, B2a to B2c, B3a, B3b, B4a, B4b, B5a, B5b, B6a, B6b, B7a, B8a, B9a, B10a to B10c, B11a, B14a, B15a to B15c, B16a, B16b, A21a to A21d, A25a, A25b |
| Killed by integration tests | 5 | W14b, W13a (listener on the target), W13b (always on the window), W13c (bubble phase): `wheel-probe.test.ts` (4, 3, 1 and 5 failing tests); B5c (no reach): `wheel-probe.test.ts` |
| Equivalent | 2 | C5d: a lead reuses the runtime-wide record. `finish` replaces the record before the next lead, so late writes never reach it; the integration test passes. C5e: no `work.catch`. `Promise.race` already subscribes to `work`, so a late rejection is handled. |
| Survived | 1 | B3c: no refit after the approach. Only an approach that overruns its deadline reaches this branch (S6). |

**Score**: 41 of 42 non-equivalent mutants killed (97.6%).

- C5a and C5b are also caught by `generated-script-busy-wheel.test.ts`, which answers Check 1.
- C5d was reported "killed" twice by unrelated wall-clock unit tests during heavy load (Check 11). It is counted as equivalent.

### Check 11: flakes

| Test | Seen | Alone |
|---|---|---|
| `script-prelude.test.ts > draws the same human delays twice for the same seed` | 1 failure in 56 unit-suite runs (mutant C5d, load average above 8) | 20 of 20 passed |
| `settle-prelude.test.ts > waits for a pending request plus the quiet window` | 1 failure in 56 (mutant C5d rerun) | 20 of 20 passed |

- Both are wall-clock bounds that predate round 4 (d327006, a2e4caf). The C5d edit cannot reach them.
- No flake in the four gate suite runs.
- Probe-harness note: two probe streams in one worktree swept each other's `.test-scratch` through the global setup. Every probe affected was discarded and rerun with `BROWSER_RECORDER_SCRATCH_SWEPT=1`; none of those failures is counted.

### Check 12: AGENTS.md

- Round-4 commits `d464903..8a6b374`: 18 Conventional Commits in English (12 `fix:`, 3 `refactor:`, 2 `test:`, 1 `docs:`), one per group. None carries `Co-Authored-By` or AI attribution (0 matches).
- `lint:strict`, knip and dependency-cruiser pass. No new runtime dependency. `package.json` is untouched by round 4.
- Nothing evades site controls:
  - Round 4 adds no fingerprint, CAPTCHA or detection handling.
  - Block detection still stops the replay at the block page in both modes (`::block` then `::error`, secret probe).
  - No page-world code was added.
- No `headless: false` in the probes; every probe ran headless.

### New finding C6: a plain drag waits for a drop zone the drop removed, and holds the next step

**Where.** `src/script-generation/domain/input-prelude.ts:96-97`, added by B10 (73632cf):
```js
await guard(source.dragTo(target));
await pointing.rest(target, null);
```
`pointer-prelude.ts:141-145` `rest` calls `measure(locator, null)`, which is `locator.boundingBox({ timeout: boundedMs(BOX_TIMEOUT_MS, null, now) })`, so it waits 1000 ms (`input-budget-prelude.ts:9`) for an element that is gone.

**Evidence.** Input rig, recorded mode: a click at 2000 ms, then a drag at 2030 ms (too little time for an approach, so the plain `dragTo` runs), then a click at 2400 ms. The page removes `#drop` on the drag's own mouseup.

| Case | Runs | Next-step marker |
|---|---|---|
| Plain path, drop zone removed | 3 | +746, +740, +739 ms |
| Plain path, drop zone kept | 3 | +1, +0, +2 ms |
| Carry path, removed / kept | 3 / 3 | +15..+21 / +17..+24 ms |
| Plain path, removed, mutant B10b (no `rest`) | 3 | +2, +1, +5 ms |

**Why it matters.**
- It breaks "Recorded-mode budget" ("The ±100 ms tolerance MUST hold") and script-generation "Absolute-offset scheduling" ("Human-input simulation MUST NOT delay any step past its offset").
- Bookkeeping for the next approach's start point costs up to a second of replay timing.
- The trigger is:
  - the plain `dragTo` path, taken when the lead had less than `MOVE_FLOOR_MS` (for example after a late previous step) or found no clear point;
  - and a page that removes the drop zone in response to the drop: an empty-column placeholder, or a drop-to-delete zone.
- In human mode the same second is added, but no offset is broken.
- It meets the bar used for C4 (round 2, a lookup that waited for an element the page had removed): a measured marker violation with a simple fix. It was introduced this round, and no test covers a removed drop zone.

**Fix direction.**
- The drop zone was hit a moment ago. Bound the measure as the wheel read-back is bounded (`WHEEL_READBACK_LOOKUP_MS`), or by the next step's deadline, and forget the point when nothing answers.
- Alternatively, forget the point without measuring.
- RED tests:
  - Unit: a plain drag whose target `boundingBox` waits for its timeout ends within the short bound and forgets the point.
  - Integration: the probe above, with the next marker within +100 ms.

### New finding C7: no TDD Cycle Evidence for Phase 11 (Strict TDD protocol)

- `apply-progress.md` has TDD Cycle Evidence tables for Phases 1 to 10 (`:55`, `:137`, `:172`, `:209`).
- "Remediation round 4" (`:224-233`) has none, and neither does Engram #1799.
- In tasks.md only 11.1 and 11.7 name a RED. The RED, GREEN, triangulation and safety-net steps of 11.2 to 11.15 are not recorded.
- `strict-tdd-verify.md` makes missing TDD evidence CRITICAL.
- Mitigating evidence: every fix has a test that fails on its mutant (41 of 42 non-equivalent mutants killed), so the tests exist. What is missing is the record of the cycle.
- Fix: add the Phase 11 table.

### Finding W16: the pointer lead of a click after a scroll overruns the tolerance by a few milliseconds on a page with long tasks

Setup: generated script on the shadow page with a 150 ms task every 200 ms; `#deep` scroll at 1000 ms, clicks on `#report` at 1700 and 2500 ms. The table gives the marker of the click at 1700 ms.

| Tree | Leads | Runs | Marker | Over +100 ms |
|---|---|---|---|---|
| 5ec8c9c | both | 15 | +1..+101 | 4 |
| 5ec8c9c | wheel stripped (plain scrollTo) | 15 | +1..+103 | 9 |
| 5ec8c9c | pointer stripped | 15 | +0..+2 | 0 |
| 5ec8c9c, traced | both, 217 / 80 px | 40 / 20 | +0..+106 / +0..+102 | 10 / 5 |
| 5ec8c9c | clicks only, no scroll | 15 | +0..+3 | 0 |
| 33aef01 | both | 15 | +0..+119 | 4 |
| 33aef01 | wheel stripped | 15 | +1..+105 | 4 |

- The pointer lead's calls (moves, trial) wait for the long task. Round 3 measured +89 ms and blamed the page; stripping the pointer lead shows it is the lead.
- Not a regression: it is as bad at 33aef01. It is marginal (at most +6 ms over), and the page is busy 75% of the time.
- It is still a measured miss of the same MUST.
- Remedy: race every recorded lead in `at()` against deadline + `LEAD_END_MARGIN_MS`, as the wheel lead now is (round-3 fix direction 3). Otherwise, record the limit in decision 19, which rejects "a hard timer around the lead".

### Spec Compliance Matrix (Check 9)

Abbreviations:
- `I-PTR`: `tests/integration/script-generation/human-input-pointer.test.ts`
- `I-WT`: `.../human-input-wheel-typing.test.ts`
- `I-LB`: `.../human-input-lead-bounds.test.ts`
- `I-STR`: `.../human-input-strictness.test.ts`
- `I-VAN`: `.../human-input-vanishing-target.test.ts`
- `I-TICK`: `.../generated-script-wheel-ticks.test.ts`
- `I-PIN`: `.../input-protocol-pins.test.ts`
- `I-PROBE`: `.../wheel-probe.test.ts`
- `I-BUSY`: `.../generated-script-busy-wheel.test.ts`; `I-REL`: `.../human-input-wheel-release.test.ts`
- `I-GEN`: `.../generated-script.test.ts`
- `U-*`: `tests/unit/script-generation/*.test.ts`; `U-wheel-finish` is `wheel-prelude-finish.test.ts`, `U-wheel-deadline` is `wheel-prelude-deadline.test.ts`

Every test named below passed in both `pnpm quality` runs and in both `pnpm test:coverage` runs at 5ec8c9c (round-3 rows kept where nothing changed; round-4 tests added).

#### human-input-simulation (55 scenarios)

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Pointer approach | Click is preceded by a curved path | `U-pointer-path-prelude > is curved…`, `I-PTR > moves along a curve…` | COMPLIANT |
| Pointer approach | Dblclick, hover and check | `I-PTR > hovers the menu…and a dblclick lands too`, `I-PTR > checks a box…`, `U-input-prelude` | COMPLIANT |
| Pointer approach | Drag approaches and carries | `I-PTR > holds the button while the drag carries…`, `> drops an element on an HTML5 drop zone`, `U-input-prelude > approaches the source…` | COMPLIANT |
| Pointer approach | Select-option approach only | `I-PTR > checks a box and picks an option without a button event` | COMPLIANT |
| Pointer approach | Short move uses a short path | `U-pointer-path-prelude > gets more steps for a longer distance…` | COMPLIANT |
| Pointer approach | Inner point | `U-pointer-path-prelude > is strictly inside the box…`, `> is not the centre by default…` | COMPLIANT |
| Per-page pointer position | Second step starts where the first ended | `I-PTR > starts the second approach where the first one ended`, `U-pointer-prelude` | COMPLIANT |
| Per-page pointer position | First move | `U-pointer-path-prelude > starts from the given point and from a visible random one…` | COMPLIANT |
| Per-page pointer position | Pages are independent | `U-pointer-prelude > does not carry over to a new page…` | COMPLIANT |
| Per-page pointer position | Viewport size is null | `I-PIN > reads the visible area with viewport null…` | COMPLIANT |
| Per-page pointer position | Metrics unreadable | `U-pointer-prelude > does not move when the layout metrics cannot be read…` | COMPLIANT |
| Targets inside iframes | Click inside an iframe | `I-PTR > clicks inside an iframe where the approach ended` | COMPLIANT |
| Targets inside iframes | Frame and main frame share the pointer | `U-pointer-prelude > is shared by two locators of one page…` | COMPLIANT |
| Moving or covered targets | Target moved during the approach | `U-pointer-prelude > gives no position when the point is outside the fresh box…`, `U-input-prelude` | COMPLIANT |
| Moving or covered targets | Target still in place | `U-pointer-prelude > does a trial at the position inside the fresh box…`, `I-PTR` iframe test | COMPLIANT |
| Moving or covered targets | Covered target keeps strict failure | `I-STR > fails a click on a covered target with the strict timeout…` | COMPLIANT |
| Moving or covered targets | Unmeasurable target | `U-pointer-prelude > does not move when the box cannot be measured`, `I-GEN > keeps a click on a missing element strict…` | COMPLIANT |
| Moving or covered targets | Motion error is swallowed | `U-pointer-prelude > answers with no position when a move throws…`, `U-input-prelude` | COMPLIANT |
| Wheel scroll | Wheel reaches the position | `I-WT > scrolls an inner list exactly…`, `I-WT > ends exactly on every goal of recorded scrolls that wheel in a short window`, `I-TICK`, `I-BUSY`; probes: 207 finished ticking runs exact | COMPLIANT |
| Wheel scroll | Non-wheel box finished by scrollTo | `I-WT > scrolls a box that takes no wheel…`, `U-wheel-prelude > stops after a few bursts that make no progress…`, `I-REL` (released for a wheelless and a covered box) | COMPLIANT |
| Wheel scroll | No overshoot into outer scroller | `I-STR > wheels a list to its very end without scrolling the page behind it` | COMPLIANT |
| Wheel scroll | Late tick | `U-wheel-prelude > a tick that lands after its call returned` (several lags, a dropped tick, human mode, read-back), `I-TICK` | COMPLIANT |
| Wheel scroll | Bounded wait | `U-wheel-prelude > stops at its bound while the position keeps changing`, `> the settle of a window that is already over` (3 tests) | COMPLIANT |
| Wheel scroll | Element removed once the wheel reached the position | `U-wheel-finish > an element that went away once the wheel brought it to its position` (4 tests), `I-VAN > removed once the wheel brought it to the position`, `I-PROBE` capture-listener and shadow-root cases | COMPLIANT (a capture listener registered earlier on the window or shadow root is the documented limit of decision 21) |
| Wheel scroll | Element gone before the position was reached | `U-wheel-finish > an element that is gone before…` (3 tests), `I-VAN > removed before the wheel reached the position > keeps the strict failure…` | COMPLIANT |
| Wheel scroll | Read-back of a removed element | `U-wheel-finish > the read-back after a wheel` (4 tests), `I-VAN > removed after the exact scrollTo` (2 tests) | COMPLIANT |
| Wheel scroll | Shadow root target | `I-WT > scrolls a list inside a shadow root exactly`, `I-GEN > inside shadow trees`, `I-TICK` | COMPLIANT |
| Key-by-key typing | One key event per character | `I-WT > types one key down and up per character…` | COMPLIANT |
| Key-by-key typing | Exact value with special characters | `I-WT > ends a multi-line value with quotes and a euro sign exactly`, `I-WT > breaks the line of %j with Shift+Enter only`, `U-typing-prelude > breaks a line with Shift+Enter…`, `U-typing-prelude > plans a CRLF and a lone CR as one line break` | COMPLIANT |
| Key-by-key typing | Pauses after punctuation | `U-typing-rhythm-prelude > pauses longer after a space…`, `> pauses even longer after punctuation…` | COMPLIANT |
| Key-by-key typing | Click into the field first | `I-WT > clicks into a field that has no focus before typing` | COMPLIANT |
| Key-by-key typing | Skip the click after a click on the same target | `I-WT > skips the click into a field that a click just focused`, `U-input-context` | COMPLIANT |
| Key-by-key typing | Skip the click after Tab | `U-input-context > is true right after a Tab press`, `U-generate-script`, `U-typing-prelude` | COMPLIANT |
| Key-by-key typing | Fill fallback | `U-typing-prelude > fills with the value when the typed text differs`, `> recovers a field that dropped keys…` | COMPLIANT |
| Key-by-key typing | Password privacy | `I-STR > a typed secret > is in no evidence file…`, `> is in no output when typing it fails…`, `I-WT > prints a typed secret nowhere`, `U-failure-prelude > prints the first line of the message only…`; probe: 22 failure runs, 0 leaks | COMPLIANT |
| Recorded-mode budget | Step stays on its offset | `I-PTR > lands each recorded step on its offset within the tolerance`, `I-BUSY` | COMPLIANT on the tested pages (the requirement is broken by C6 for a plain drag whose drop zone the page removes, and marginally by W16) |
| Recorded-mode budget | Late target | `I-LB > a late scroll / click / fill / focusedFill target > keeps the step marker on its offset…`, `U-typing-prelude` clear-bound tests | COMPLIANT |
| Recorded-mode budget | Failure during a lead | `I-LB > … aborts the step at once…`, `I-WT > … aborts at once and sends no key after it, but the one in flight`, `U-*-prelude-failure`, `U-script-prelude-input > … blames the step it came from` | COMPLIANT |
| Recorded-mode budget | Compression of a pointer approach | `U-pointer-prelude > skips the moves it is already late for…`, `I-PTR > compresses an approach…` | COMPLIANT |
| Recorded-mode budget | Compression | `U-typing-prelude > compresses the rhythm…`, `U-typing-rhythm-prelude > schedules every key, overhead included, inside the window it was fitted to`, `U-wheel-prelude > compresses the ticks into a window that keeps the floor of an approach`, `U-wheel-plan-prelude` | COMPLIANT |
| Recorded-mode budget | Fallback to the instant action | `U-typing-prelude > types nothing, clicks nothing…`, `U-script-prelude-fill` | COMPLIANT |
| Recorded-mode budget | Pointer fallback | `I-PTR > runs an instant action when the gap is too short for any motion` | COMPLIANT |
| Recorded-mode budget | Drag carry bounded by the next step | `U-input-prelude > bounds the carry by the next step…`, `> releases the button when the drop cannot be reached…` | COMPLIANT |
| Recorded-mode budget | Already late step | `I-PTR` instant-action test, `U-pointer-prelude > moves nothing when the deadline leaves no room…`, `U-wheel-prelude > looks up nothing when the window is below the floor…` | COMPLIANT |
| Human mode adds natural duration | Natural duration | `U-input-prelude > runs the lead in perform without a deadline in human mode…`, `U-pointer-prelude` | COMPLIANT |
| Human mode adds natural duration | Inter-step delay unchanged | `U-timing-prelude > keeps the seed-7 inter-step waits byte-identical…` | COMPLIANT |
| Determinism under seed | Same seed, same input | `I-PTR > gives the same pointer path twice for a seed…`, `U-typing-rhythm-prelude` | COMPLIANT |
| Determinism under seed | Different seed | `I-PTR` (same test, seed 8 differs) | COMPLIANT |
| Determinism under seed | Inter-step delays preserved | `U-timing-prelude` characterization | COMPLIANT |
| Determinism under seed | No seed | `U-timing-prelude` readSeed cases | COMPLIANT |
| No page-world code and no new dependency | No page code | `I-PTR > never enables Runtime or Console on the sessions it opens`, `I-PIN`, `I-GEN > inside shadow trees > runs nothing in the main world…`; the CDP and listener probes | COMPLIANT |
| No page-world code and no new dependency | Imports unchanged | `U-generate-script > imports only patchright and node builtins in %s`; `package.json` and the lockfile unchanged | COMPLIANT |
| No page-world code and no new dependency | Markers unchanged | `I-WT > keeps the markers the replay reads…` | COMPLIANT |
| No page-world code and no new dependency | Failure evidence unchanged | `block-detection > stops when a popup lands on a block page…`, `I-STR > a typed secret > is in no evidence file…` | COMPLIANT |
| No page-world code and no new dependency | Deterministic output | `U-render-input > is the same when run twice…`, golden byte tests | COMPLIANT |

#### script-generation (29 scenarios)

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Absolute-offset scheduling | Offset wait | `I-GEN > absorbs a slow step instead of shifting the steps after it` | COMPLIANT |
| Absolute-offset scheduling | Late step | `I-GEN` late-step cases | COMPLIANT |
| Absolute-offset scheduling | Pointer motion does not delay the step | `I-PTR > lands each recorded step on its offset…`, `I-LB`, `I-BUSY` | COMPLIANT on the tested pages (the requirement is broken by C6) |
| Event-to-code mapping | Multi-tab | `U-generate-script` multi-tab golden and page2 cases | COMPLIANT |
| Event-to-code mapping | Unknown event type | `U-generate-script` unsupported type | COMPLIANT |
| Event-to-code mapping | Scroll inside a shadow root | `I-GEN > inside shadow trees`, `I-TICK`, e2e `record-replay-roundtrip > replays scrolls inside shadow roots…` | COMPLIANT |
| Event-to-code mapping | Same-URL reload awaited | `I-GEN` navigation cases | COMPLIANT |
| Event-to-code mapping | Cross-URL navigation awaited | `I-GEN`, `U-settle-prelude > path parameters` (2 tests), `U-settle-prelude > arming per page > lets an action on another page leave a hop that page started on its own visible` | COMPLIANT |
| Event-to-code mapping | Earlier navigation never satisfies | `I-GEN`, `U-settle-prelude > arming per page > still hides a hop that happened before an action on that same page`; probe A2-1 | COMPLIANT |
| Event-to-code mapping | Navigation armed before the action | `I-GEN`, `U-settle-prelude > arms only the page of an input step, when its action runs`, `U-typing-prelude > arms a focused field right before its first acting call…` | COMPLIANT |
| Event-to-code mapping | Missing navigation | `I-GEN`, `U-settle-prelude` | COMPLIANT |
| Event-to-code mapping | Click navigation still armed with motion | `U-settle-prelude > arms an input step only when its action runs, after the approach` | COMPLIANT |
| Event-to-code mapping | Passive plans never arm | `U-settle-prelude > never arms a passive input step` | COMPLIANT |
| Event-to-code mapping | Click-into-field decided at generation | `U-generate-script > marks a fill after a click on the same field as already focused`, `U-render-input` | COMPLIANT |
| Timing environment contract | Unknown mode | `U-timing-prelude`, `U-script-prelude` (`banana`) | COMPLIANT |
| Timing environment contract | Seed feeds both streams | `U-timing-prelude > gives the same values for the same seed…`, `I-PTR` seed test | COMPLIANT |
| Human timing mode | Range respected | `U-script-prelude` / `I-GEN` human cases | COMPLIANT |
| Human timing mode | First step | same | COMPLIANT |
| Human timing mode | Typed fill | `I-WT > ends a multi-line value…` (human) | COMPLIANT |
| Human timing mode | Sensitive value | `U-script-prelude-fill > prints a sensitive value nowhere` | COMPLIANT |
| Human timing mode | Seeded determinism | `U-timing-prelude > computes the same sequence for the same seed…` | COMPLIANT |
| Human timing mode | Rhythm replaces the uniform delay | `U-typing-rhythm-prelude > is skewed…`, `> pauses longer after a space…` | COMPLIANT |
| Best-effort hover | Hover obscured by a modal | `I-GEN > skips a hover that a modal covers…` | COMPLIANT |
| Best-effort hover | Hover target missing | `I-GEN > warns and continues when the hover target does not exist` | COMPLIANT |
| Best-effort hover | Hover that works | `I-PTR > hovers the menu through real mouse moves…` | COMPLIANT |
| Best-effort hover | CSS menu hover still performed | `I-GEN > still performs the hover of a CSS menu without a warning` | COMPLIANT |
| Best-effort hover | Skipped hover as last step | `I-GEN > warns about a skipped hover that is the last step, then finishes` | COMPLIANT |
| Best-effort hover | Click strictness unchanged | `I-GEN > keeps a click on a missing element strict after a skipped hover` | COMPLIANT |
| Best-effort hover | Hover moves first | `I-PTR > hovers the menu through real mouse moves…` | COMPLIANT |

**Compliance summary**: 84/84 scenarios have a covering test that passed. 13/15 requirements are complete:
- "Recorded-mode budget" is broken by C6 (a plain drag holds the next step about 740 ms when the drop removes the drop zone) and marginally by W16 (up to +106 ms on a page with 150 ms tasks). No scenario test covers either case.
- script-generation "Absolute-offset scheduling" ("MUST NOT delay any step past its offset") is broken the same way.
- C5's violation is gone: 400 busy-page scroll markers at most +3 ms.

### Correctness (Static Evidence)

| Requirement | Status | Notes |
|---|---|---|
| Pointer approach, Per-page pointer position, Targets inside iframes | Implemented | B9 independent draws (`PATH_DRAWS` 12); B10 kept point after select, plain drag and carry. |
| Moving or covered targets | Implemented | B11: a lead below `MOVE_FLOOR_MS` measures nothing. |
| Wheel scroll | Implemented | C5 bound (`within`, `lastPollStart`, per-lead outcome); B3 fit-first; B4 any distance wheels; B5 clamp to `state.max`; W13/W14 listener placement and release. |
| Key-by-key typing | Implemented | B1 first line only (`failure-prelude.ts:68`); B2 Shift+Enter (`typing-prelude.ts:38`); B7 bounded closing read (`:83`); B8 arm after the rhythm wait (`:68-69`). |
| Recorded-mode budget | Partial | C6 (`input-prelude.ts:97`) and W16. |
| Human mode, Determinism, No page-world code | Implemented | Goldens differ only by `page:` options and prelude text. |
| script-generation: Absolute-offset scheduling | Partial | C6, W16. |
| script-generation: Event-to-code mapping | Implemented | A2-1 per-page arm (`settle-prelude.ts:45-47,81-83`); A2-5 path parameters stripped on both sides (`origin-and-path.ts`, prelude copy with parity test). |
| script-generation: Timing contract, Human timing, Best-effort hover | Implemented | Unchanged this round. |

### Coherence (Design)

| Decision | Followed? | Notes |
|---|---|---|
| 2 Arming (per page) | Yes, one detail | Per-page arm implemented. For a focused field the code arms before `clearField` (`typing-prelude.ts:69-70`); the decision says "after the wait for the field and the clear" (S7). |
| 11 Wheel run | Yes | `within` races the whole lead through the `timeout` port; `lastPollStart`; per-lead record. The text matches the code. |
| 13 Fill sequence | Yes | Shift+Enter, CRLF/CR folded, bounded closing read, first line of a failure only. |
| 15 Recorded windows | Yes, except C6 | Overhead out of the scaled part (B6); B11 floor. The plain-drag `rest` is not bounded by any window. |
| 17 Layout | Yes | `prelude-limits.test.ts` enforces the stated limits; the exceptions are as listed. |
| 19 Lead lookups | Yes | Pointer leads are not raced against the deadline, by design; W16 is the measured cost. |
| 21 Element removed by the scroll | Yes | Listener on the window or shadow root, capture phase, removed on release; the documented limit reproduces exactly. SECURITY.md wording lags (S1). |

### TDD Compliance

| Check | Result | Details |
|---|---|---|
| TDD Evidence reported | No (Phase 11) | No TDD Cycle Evidence table for 11.1 to 11.16 (C7). |
| All tasks have tests | Yes | Every code task has tests that kill its mutants (41/42). |
| RED confirmed (tests exist) | Partly | 11.1 (`wheel-prelude-deadline.test.ts`, `generated-script-busy-wheel.test.ts`) and 11.7 name their RED; the others do not. All named files exist. |
| GREEN confirmed (tests pass) | Yes | All pass in both quality and both coverage runs. |
| Triangulation adequate | Mostly | C5 four deadline cases plus integration; A2-1 four cases; B2 three line-break forms. Not covered: a removed drop zone (C6), an approach that overruns before the wheel refit (B3c), a contenteditable line break (S5). |
| Safety Net for modified files | Not reported | No Phase 11 safety-net record. |

**TDD Compliance**: 2/6 checks fully passed (C7).

### Test Layer Distribution (test files touched by round 4)

| Layer | Files | Tools |
|---|---|---|
| Unit | 20 (`tests/unit/script-generation/*`; 2 new: `prelude-limits`, `wheel-prelude-deadline`; new support `concurrent-clock.ts`) | Vitest, virtual clocks |
| Integration | 7 (2 new: `generated-script-busy-wheel`, `human-input-wheel-release`) | Vitest + headless Patchright Chromium |
| E2E | 0 | n/a |

### Changed File Coverage

| Scope | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| All files | 98.20% | 94.76% | 98.37% | 99.02% |
| `src/script-generation/domain` | 99.46% | 98.98% | 100% | 100% (only `input-context.ts` below 100: 95/95/100/100) |

- `origin-and-path.ts` and `render-input.ts` are fully covered.
- The preludes are `String.raw` text, so V8 coverage does not measure the JavaScript inside them. Mutants (41/42) and probes stand in for it.

### Assertion Quality

| File | Line | Assertion | Issue | Severity |
|---|---|---|---|---|
| `tests/unit/script-generation/pointer-prelude.test.ts` | B11 block | `expect(subject.pointing.stateOf(page)).toBeDefined()` | Precondition before the real assertion (`toBeUndefined` after the late lead), not a lone type check | none |

- Empty-collection assertions (`boxTimeouts`, `calls`, `wheels`, `glides`, `scrollWithin`, `offenders`) all have companion non-empty tests. `prelude-limits` has a positive control.
- No tautologies, ghost loops or CSS-class assertions in the round-4 test diff.

**Assertion quality**: 0 CRITICAL, 0 WARNING

### Quality Metrics

- typecheck (node, in-page, tests), `eslint --max-warnings 0`, prettier, knip and dependency-cruiser: all pass in both quality runs.

### Issues Found

**CRITICAL**
1. C6: `input-prelude.ts:97` (B10, 73632cf). After a plain `dragTo`, `pointing.rest(target, null)` waits up to `BOX_TIMEOUT_MS` (1000 ms) for a drop zone the page removed on the drop. The next step's marker comes +739..+746 ms late (3/3); with the mutant that removes `rest`, +1..+5. This breaks "Recorded-mode budget" and "Absolute-offset scheduling". Fix: a short bound, or forget the point.
2. C7: no TDD Cycle Evidence for Phase 11 (`apply-progress.md:224-233`, Engram #1799). Strict TDD protocol. Fix: add the table.

**WARNING**
1. W16: on a page with 150 ms tasks every 200 ms, the pointer lead of a click that follows a scroll ends its step up to +106 ms late (at 5ec8c9c, 13 of 30 A/B runs and 15 of 60 traced runs over +100; 4 of 15 at 33aef01; 0 with the pointer lead stripped). Pre-existing and marginal; race all recorded leads, or document the limit in decision 19.

**SUGGESTION**
1. S1: SECURITY.md:63-64 says the scroll listener is kept "on the scrolled element"; it sits on the window or the shadow root and is removed on release.
2. S2: `wheel-prelude.ts:23-34`. If `readWheelProbe` throws right after `armWheelProbe` succeeded, nothing releases the probe (normally a destroyed context).
3. S3: with `DEBUG=pw:api`, Patchright logs each typed key on stderr (`elementHandle.type("Z")`). It is opt-in and the same class as the old `fill` call log. Consider blanking `DEBUG` for every replay (`replay-runner.ts:85` does it only with a certificate) or say so in SECURITY.md.
4. S4: Shift+Enter in a single-line input inside a form still submits it. A recorded input value cannot contain a line break, so this is unreachable from a real recording.
5. S5: the contenteditable line break has no committed test; only the probe covers it.
6. S6: mutant B3c survives. No test makes the wheel approach overrun so the refit matters.
7. S7: decision 2 says a focused field arms after the clear; the code arms before `clearField` (`typing-prelude.ts:69-70`). Align one of them.
8. S8: `prelude-limits.test.ts` exempts by name, so a long new `createX` helper would pass.
9. S9: on a page with 150 ms tasks, the single tick of a short scroll was dropped in 20 of 20 runs. The start read in `sendTicks` is not part of the fit. Timing and position stay right; only the human-like wheel is lost.
10. S10: `own.hasTicked` is set after `mouse.wheel` returns (`wheel-prelude.ts:65-66`). A lead cut while its first tick is in flight would skip the read-back (0 of 239 traced runs). Setting it before the call costs at most one read-back.
11. S11: two older wall-clock unit tests failed once each under heavy load (Check 11); 0/20 alone.

### Verdict

**FAIL**

- C5 is fixed and holds under 400 busy-page markers. C2, W13 (within its documented limit), W14, B1 to B16, A2-1 and A2-5 are behaviourally fixed.
- B10 introduced C6: a plain drag holds the next step about 740 ms when the page removes the drop zone, which breaks the ±100 ms MUST again.
- Strict TDD evidence is missing for Phase 11 (C7).
- Gates: `pnpm quality` x2, `pnpm test:coverage` x2 and `pnpm build` x2 all exit 0. 4353 tests passed, 7 skipped; 98.20/94.76/98.37/99.02% coverage.
- Mutation: 41 of 42 non-equivalent mutants killed.
