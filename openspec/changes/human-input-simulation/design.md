# Design: Human-like input during replay

## Technical Approach

Builds on `replay-run-log` (lands first): `createRuntime(context, { close })`,
the shared `failure` signal raced by `rt.at`, `waitForNavigation`, `settle`,
`nextPage` and `filesSet`, the scroll runtime in `scroll-prelude.ts`
(`createScrolling`) and the markers `::nav`, `::request`, `::block`,
`::evidence`. Also builds on the page-initiated-navigations fix
(`rt.at(offset, { isPassive: true })` for scroll and hover). This change adds
no marker.

Each input step becomes an **input plan** with two phases:

- `lead(deadline)`: approach, wheel or typing. Best effort. Errors are swallowed,
  except the failure signal.
- `perform()`: the strict Patchright call, unchanged.

```js
const input5 = rt.click(page1.getByRole("button", { name: "Send" }), { button: "right" });
await rt.at(1500, { input: input5 }); rt.mark(5);
await input5.perform();
```

| Mode | When `lead` runs | When `perform` runs |
|---|---|---|
| recorded | Inside `rt.at`, before the marker. It ends `LEAD_END_MARGIN_MS` before the offset, then `pace` sleeps the rest. | After the marker. |
| human | No lead inside `rt.at`; nothing is drawn before the marker. | After the marker. It runs the lead first, with no deadline, then acts. Motion is part of the step. |

## Architecture Decisions

| # | Decision | Choice | Rejected | Rationale |
|---|---|---|---|---|
| 1 | Step shape | `const inputN = rt.<kind>(…)`, then `rt.at(offset, { [isPassive,] input: inputN })`, then `await inputN.perform()`. Non-input steps are unchanged. | A hidden "pending input" slot; the locator rendered twice; an `rt.step()` wrapper (replay-run-log rejected it too). | Explicit. It keeps `::step` at the offset, and strict errors are raised after the marker, so error attribution stays as before. |
| 2 | Arming | `rt.at` decides whether to arm (`!isFollowUp && !isPassive`). The plan decides when: once, right before its first acting event, and only on the page the step acts on (a per-page arm: a step on another tab never consumes it). That event is the click-in or first key of a fill (for a field that is already focused, after the wait for the start of the typing and right before the clear that precedes the first key: the clear is the first event that acts on the field, so a navigation it causes still counts for the step; S7 settled it this way and a test pins the order), the button press of a drag, or the final call otherwise. Scroll and hover plans never arm. A tab the person opens acts on no page that exists yet, so its step is rendered `isPassive: true` and arms nothing (it keeps its pause), which stops it from hiding a navigation another page already made (B2-2). | Arming before the approach (spec scenario). | It keeps today's "armed right before the action" window. A fill that submits on its last key (OTP) is armed before its typing, which runs ahead of the marker. |
| 3 | Failure signal | Every wait in `lead` and `perform` goes through `guard(p)`. `guard` races `p` against `failure`, and against the deadline in a lead. The lead's catch rethrows when `failure` has settled. A drag releases the button in `finally`. | Swallowing every error. | A block aborts at once. Replay-run-log's rule that no action runs on a block page is kept: `lead` starts after `at`'s pending document check. |
| 4 | Path | Cubic Bezier from S to E, then a straight segment from E to T. Positions are sampled at arc length `L·ease(i/n)` (`easeInOutCubic`, `ARC_SAMPLES`). One `mouse.move` per step, with an equal time slice `D/n` per step. Fitts duration: `MOVE_BASE_MS + MOVE_MS_PER_BIT·log2(1+dist/width)`, clamped, with jitter. `n = clamp(dist/PATH_PX_PER_STEP)`. Control points sit at 0.2–0.4 and 0.6–0.8 along the line, with a perpendicular spread of `≤ CONTROL_SPREAD_RATIO·dist`, capped. Every path plan draws `PATH_DRAWS` values. | Linear moves or `steps` (`mouse.move` and `dragTo`); per-step jitter draws. | A bell-shaped speed profile. A fixed draw count keeps the seeded output independent of geometry. |
| 5 | Inner point and overshoot | T is a triangular random point in the box inset by `INNER_MARGIN_RATIO`, intersected with the visible area. If that region is empty, there is no motion. Overshoot happens only when `dist ≥ OVERSHOOT_MIN_DISTANCE_PX` (chance `OVERSHOOT_CHANCE`, `OVERSHOOT_RATIO` of the distance). It is clipped so T' stays inside the inset box, with no overshoot below `OVERSHOOT_MIN_PX`. A correction of `CORRECTION_STEPS` follows. | A free overshoot. | The turn happens over the target itself. |
| 6 | Visible area | CDP `Page.getLayoutMetrics` → `cssLayoutViewport.clientWidth/Height`, read once per plan through a per-call `context.newCDPSession(page)` that is detached in `finally`. It works for `viewport: null` and for emulated viewports. If the read fails, there is no motion. All points are clamped to `[EDGE_GUARD_PX, size−EDGE_GUARD_PX]`. The first point on a page is a random visible point, drawn always. | `page.viewportSize()` (null in window mode); the recorded display (its size includes the browser frame); page code. | Protocol only, no `Page.enable`, and it is the same session pattern as scrolling. |
| 7 | Pointer state | Node keeps a `Map<Page, {x,y}>` from `locator.page()`, in main-frame coordinates. iframe boxes are main-frame boxes, so frames share the page's state. After a positioned action the state is T. After a plain action it is the centre of the last measured box. A new page has no state. | Reading the position back from the page. | No page code. |
| 8 | Moving or covered targets | After the approach: re-measure the box (`boundingBox({timeout})`). If T is inside the fresh box minus `EDGE_GUARD_PX`, do `trial: true` at that position (`TRIAL_TIMEOUT_MS`), then act with `position = T − box.origin`. Otherwise act with no position. Every lead wait is bounded by `min(cap, deadline − now)`: `BOX_TIMEOUT_MS`, `TRIAL_TIMEOUT_MS`, `KEY_TIMEOUT_MS`, `PROBE_TIMEOUT_MS`, `WHEEL_SETTLE_MAX_MS`. | Acting at a stale point; `force`. | A partly covered random point would otherwise retry until the action timeout. The plain action keeps today's strict semantics. |
| 9 | Hover side effects | The straight final segment starts inside the target box (E is at most `FINAL_APPROACH_MAX_PX` from T). The eased, slow tail and the overshoot therefore stay on the target. The fast middle is bounded to a lens around the line. | Decoy or avoidance paths (out of scope). | What remains: instant CSS `:hover`, `mouseover` and `mouseenter` fire on elements crossed mid-path, as for a person. A menu that opens and covers the target fails the trial, and the plain action then waits as today. Hover `::warn` is unchanged. |
| 10 | Wheel point | Element: four fixed candidate points (fractions of the visible box) are tested by an isolated-world probe found through the existing dispatch technique. A point is clear when its deepest hit element (shadow roots pierced) has the target as nearest wheel-scrollable ancestor on the axis. Page: same test in the main frame, where the nearest scroller must be `document.scrollingElement`. If no point is clear, the probe fails, or the frame is unreachable, there is no wheel and `scrollTo` runs alone. | CDP alone (`DOM.getNodeForLocation` cannot tell scrollability; `DOMSnapshot` is a whole-document dump per step); a blind wheel. | Uses the existing isolated world, as the proposal allows. No main-world code. Fractions map frame-local results onto the main-frame box. |
| 11 | Wheel run | `WHEEL_NOTCH_PX` ticks in bursts of `WHEEL_BURST_TICKS`. Spacing inside a burst is eased between `WHEEL_TICK_FAST_MS` and `WHEEL_TICK_SLOW_MS`, with `WHEEL_BURST_PAUSE_MS` between bursts. The last tick is the remainder, so the sum of the deltas equals the remaining distance. There are at most `WHEEL_MAX_TICKS`. The scroll state is read after each pause (target kept under an isolated-world symbol, released in `finally`). No progress stops the wheel. `mouse.wheel` returns before Chromium applies the scroll, so a tick can still be on its way when the call returns. In a recorded window the ticks therefore end `WHEEL_SETTLE_RESERVE_MS` before the lead's deadline, and a settle poll (`WHEEL_POLL_MS`) then waits until the element reaches the position the ticks sent lead to, or stops changing when that is not known; it ends at the deadline and at `WHEEL_SETTLE_MAX_MS`: in a recorded window the last poll starts a poll's time before the deadline (`lastPollStart`), and the whole lead (arm, ticks, settle, release and detach) is bounded by `deadline + LEAD_END_MARGIN_MS`, so a page with long tasks cannot hold the marker (verify C5). Since round 5 the race is made once, for every kind of lead, by the plan (decision 19), and the wheel no longer carries a `timeout` port of its own; what is left of a cut lead runs on, perform waits for it, and its failure is nobody's. A cut-short lead writes into its own outcome record, so its late findings reach no later finish. Without a deadline it also ends once the position has stayed put for `WHEEL_STABLE_MS` short of the expected one (a clamped target cannot be reached; in a recorded window the deadline is the bound and costs nothing). Each tick's `mouse.wheel` call costs real time (median 15 ms, p90 54 ms), so `fitWheel` counts `WHEEL_CALL_COST_MS` per tick and the ticks start that much earlier: a recorded wheel no longer drops its last tick. A window below `MOVE_FLOOR_MS + WHEEL_SETTLE_RESERVE_MS` skips the wheel. The approach reads the visible area through three protocol calls before it can tell whether its window still holds `MOVE_FLOOR_MS`, so the ticks are fitted with `MOVE_FLOOR_MS + WHEEL_APPROACH_READ_MS` (40 ms) kept aside: before this, a compressed wheel never sent a tick in production (0 of 8 headless runs at 700 and 900 ms), because the read used up the floor; the unit rig now charges the same protocol cost, so it cannot hide it again (B2-1). The plan starts from the position the lead read when it began and does not read it again, so on a busy page the single tick of a short scroll is no longer dropped (S9). `fitWheel` fits first, with the floor of the approach kept aside, then the approach gets what the fitted ticks leave and the fit is done again if it ran over (B3: the compressed gaps respect `WHEEL_TICK_FLOOR_MS` on average, and a scroll of any distance wheels, with no minimum). The goal is clamped to what the target can scroll (`max` and `min` read by the probe: an axis starts at zero, or at minus its extent for a right-to-left or vertical-rl scroller or when its offset is already below zero), so a tick never chains into the scroller behind (B5, B2-4). Measured limits (verify S16): at 600 ms on the busy fixture the last tick is still dropped in about 9% of idle runs, because a burst's slow call takes 56 to 65 ms against a 15 ms budget; the result is exact either way, since the settle and the read-back correct it. The earlier claim that it is "no longer dropped" was too strong. `own.hasTicked` is set before `mouse.wheel` is called, because a tick in flight may land after the exact `scrollTo` and then the read-back must run; it costs one read-back when a call fails before sending anything (S10). `perform` always finishes with the isolated-world `scrollTo`, and after a scroll that sent ticks it waits `WHEEL_READBACK_MS`, reads the position back in the isolated world and applies the `scrollTo` once more when a late tick moved it. The read-back looks the element up for `WHEEL_READBACK_LOOKUP_MS` only (decision 20). | Finishing only when short; trusting the settle poll alone (verify C2: a tick sent at the deadline landed after the exact `scrollTo`). | Bounded, never chains past the target, and exact: the settle makes the late tick rare, the read-back makes it harmless. Both run in the isolated world only. |
| 12 | Typing rhythm | Per key: a log-normal interval (`KEY_MEDIAN_MS`, `KEY_SIGMA`, clamped `KEY_MIN_MS`–`KEY_MAX_MS`) and a hold of `KEY_HOLD_MS` (`pressSequentially(key, { delay: hold })`). Bursts of `BURST_KEYS` run at `BURST_SPEEDUP` and are separated by `BURST_BREAK_MS`. Extra `SPACE_PAUSE_MS` follows a space and `PUNCTUATION_PAUSE_MS` follows `.,;:!?`. `FIRST_KEY_DELAY_MS` follows the click-in. Each key draws a fixed number of values. It does not depend on `BROWSER_RECORDER_HUMAN_DELAY`. | The tenth-of-range uniform delay. | The spec replaces it. |
| 13 | Fill sequence | Optional click-in, through a motion click with a trial. Read `inputValue`; clear with `fill('')` only when the field is not empty or the value is unreadable. Type each code point with `pressSequentially`, bounded; a line break (CRLF, CR or LF, normalized to one `\n` key) is pressed as Shift+Enter, which breaks a line in a textarea and in a contenteditable without submitting a form (B2), and only there: a field that is not a `textarea` or a contenteditable host (asked once, with `locator.and`, no page code) or that cannot be asked counts as single-line, where the same chord submits the form, so typing stops before the line break and the closing `fill` ends the value (S4); the first throw stops typing. `perform` checks `inputValue({ timeout: KEY_TIMEOUT_MS })` (bounded, so a field that vanished costs one second, B7) `=== value`, otherwise runs `fill(value)` (strict, default timeout). That fallback is the only strict point. Errors from key calls are never printed, and a failure prints only the first line of its message, because the call log of a failed `fill` contains the typed value (B1). | Always `fill('')` (an extra `input` event). | The field ends exact. Strictness and the error text are as before. Nothing carries the value. |
| 14 | Click-in rule | Generation time, in pure `input-context.ts`: walk back over follow-ups and passive steps. The first action decides. A click or dblclick on the same page and target identity (locator, nth, framePath), or a `press` of `Tab` or `Shift+Tab`, means the field is already focused, emitted as `{ isFocused: true }`. Otherwise the fill clicks in. | A runtime focus check (needs page code). | Deterministic and testable. What remains: an autofocused field gets a click the person did not make. |
| 15 | Recorded windows (owner choice) | Fill: capture stamps the last keystroke. The rhythm is planned up front, and typing starts at `max(now, deadline − D)`, so it ends at the offset. Approach (click, dblclick, check, hover, select, drag source) and wheel (scroll stamps the last scroll event) also end at the offset. Drag carry (stamped at the drop) runs in `perform`, bounded by the generated `nextOffsetMs − CARRY_END_MARGIN_MS`. The lead's window is `[now, offset − LEAD_END_MARGIN_MS]`. If the plan does not fit, delays are scaled by `s = window/D`; for typing, the per-key overhead (`KEY_OVERHEAD_MS`) stays out of the scaled part, so the compressed run does not overrun its deadline (B6). Every recorded lead ends by its deadline plus `LEAD_END_MARGIN_MS` (decision 11, C5); a pointer lead with less than `MOVE_FLOOR_MS` left measures nothing and opens no session (B11). Below `MOVE_FLOOR_MS`, a compressed key interval under `KEY_FLOOR_MS`, or a wheel tick under `WHEEL_TICK_FLOOR_MS`, nothing runs and `perform` does today's instant action. | The proposal's window after the offset. | It reproduces when the person typed or scrolled. `::step` stays at the offset, is never early (`generated-script.test.ts` asserts `≥ offset` and `< offset + 100`), and strict calls run after the marker. A held button never crosses the marker. |
| 16 | Seeding | `timing-prelude` reads the seed once. The main stream `mulberry32(seed)` serves `beforeStep` only, so its sequence is unchanged. In human mode a fill advances it by one draw per code point (`LEGACY_KEY_DRAWS`), so the delays after a fill stay byte-identical. Input streams: `mulberry32(derive(derive(derive(seed, INPUT_STREAM_KEY), planOrdinal), purpose))`, where `derive` is the murmur3 `fmix32` of `seed ^ imul(key+1, 0x9e3779b9)` and the purposes are `APPROACH`, `TYPING`, `WHEEL` and `CARRY`. `planOrdinal` is the creation order of the plans. | One shared input stream. | A skipped or compressed step never shifts later steps. No value or secret feeds a stream. |
| 17 | Layout | The new JS lives in new preludes, in `String.raw` like the existing ones. `script-prelude.ts` only wires `createInput` and the `at` option. Prelude JS follows the lint limits of AGENTS.md (40 lines per function, 3 parameters, complexity 10, nesting depth 3, 3 nested callbacks, named constants), and `prelude-limits.test.ts` enforces all of them on two generated scripts, a plain one and one that carries the certificate prelude (complexity, depth and callbacks through ESLint's own `Linter`): functions with more parameters take option objects (`withSession`, `callInWorld({ session, world }, fn, args)`, `lead(page, chain, options)`). The size exceptions are an exact list in that test, each with a reason, and an entry that no function needs fails the test: eight `create*` factories (they own the closure their members share), the serialized page probe `armWheelProbe` (helpers must be nested) and the parameter count of the older block `check`. No function is exempt from the complexity limit: round 5 split `wheelOn`, the typing `lead`, the runtime `at` and `parseHandoff` (B2-6). Every member of a factory is within the limits. Isolated-world functions are self-contained, with helpers nested, because they are serialized with `toString()`. | Embedding compiled TypeScript through `toString()`. | The output stays deterministic across builds and coverage tools. |
| 18 | Failure attribution in a lead (verify W5) | Recorded mode keeps the failure's attribution to the previous step (`::error -` for the first). The marker of step N is never printed early, and a lead that fails does not print it either. | Printing `::step N` before raising a lead failure; attributing to N without a marker. | The rule that markers are never early wins: step N's marker belongs at its offset, so a failure that arrives before it cannot carry N's number. The failure usually comes from what the previous step started (its navigation, its response), but step N's own click-in, keys or wheel can trigger it too, so the attribution is a consequence of the marker rule and not a claim about the cause. Human mode leads after the marker, so there the failure names its own step. Pinned by `script-prelude-input.test.ts`. |
| 19 | Lead lookups (verify C1) | Every lookup a lead makes goes through `boundedMs(PROBE_TIMEOUT_MS, deadline, now)` (scroll frames and element dispatch, through a `lookupMs` function that shrinks with the deadline) or the box and trial caps of decision 8, and the whole lead is raced against the failure signal in `makePlan`. A wheel lead below `MOVE_FLOOR_MS + WHEEL_SETTLE_RESERVE_MS` is skipped. A bound is computed right before each call it limits, so one lookup that uses up the window leaves the next one no time (the clear of a focused fill reads and then fills: verify C3). A window's pointer path skips the moves it is already late for and always sends the target; without a window every move is sent. Round 5 (W16) made the race general: `makePlan` races every recorded lead, whatever its kind, against `deadline + LEAD_END_MARGIN_MS` (the step's own offset) through a `timeout` port, and `perform` awaits what is left of the lead before it acts, so a leftover approach never overlaps the action. On a page with a 150 ms task every 200 ms the click after a scroll landed up to +106 ms late (10 of 30 over +100 before, 0 of 30 after). A failure of the replay still rethrows from the lead at once; the failure of work nobody waits for is swallowed. | Racing only the wheel (it left the pointer lead of a click unbounded); a hard timer around each call. | A late target must not delay the marker, and a failure must not wait for a lookup. Skipping late moves keeps a path with slow listeners inside its window while the seed still gives one path in human mode. |
| 20 | Read-back lookup (verify C4) | `withSession`, `probeElement` and `positionOf` take their lookup bound from the caller with no default; only the step's own `scrollTo` keeps the strict element timeout, by name (`scrollTo` wraps `strictLookupMs`). The read-back after a wheel passes `WHEEL_READBACK_LOOKUP_MS` (50 ms), the same bound as the bounded `scrollWithin` of decision 21. An element that the exact `scrollTo` found a moment ago and that a lookup cannot find now was removed by the page, and leaves nothing to correct. Only the failure of the replay is rethrown. | A default bound inside `withSession`; reusing `PROBE_TIMEOUT_MS` (500 ms, past the ±100 ms tolerance); a read-back bound by the next step's offset (the finish does not know it). | The read-back fell back to the 10 s element timeout and delayed every later step by about 9 s when a page removed the scrolled element. With no default bound, an unbounded lookup cannot be written by accident. |
| 21 | Element removed by the scroll (verify W12) | The wheel probe keeps, under its isolated-world symbol, the position of the last `scroll` event of its target (a capture listener on the `window`, or on the target's shadow root when it lives in one, filtered by `event.target`; it runs before the page's own listeners on every node below it, and a detached element reads zero). Limit: a page listener registered earlier on that very node (the same window or shadow root) still runs first and can remove the element before the position is kept. The listener is removed on every path once armed, also when the target has no clear point for the wheel (W14). `settle` answers where the element was last seen. If that is the recorded position (the wheel itself brought the element there), `finish` applies the exact scroll through `scrollWithin` with the `WHEEL_READBACK_LOOKUP_MS` bound, and an element that is gone then counts the step as done: the page removed it in response to the scroll, as it would for a person. If the element was gone before the position was reached, `finish` keeps the plain strict `scrollTo`. The failure of the replay is always rethrown. | Treating every vanished element as done (it would hide a locator that never matched); keeping the strict failure for both cases. | Owner decision: a wheel scroll that reaches its position and makes the page swap its content is a success; an element that is missing before that is the failure the plain `scrollTo` reports today. |
| 22 | Bookkeeping after an action (verify C6) | Every lookup that only keeps a record after an action is short-bounded by `AFTER_ACTION_LOOKUP_MS` (50 ms), like the wheel read-back: the box that a plain drag ended on is measured with that bound, and the kept pointer point is forgotten when nothing answers. | The default `BOX_TIMEOUT_MS` (1 s); skipping the measure. | A page may remove the drop zone on the drop; waiting a second for it held the next marker about 740 ms late (3 of 3 runs), breaking the ±100 ms MUST. |

Named constants (initial values; apply tunes them only through tests):

| Prelude | Constants |
|---|---|
| path | `PATH_PX_PER_STEP 12`<br>`PATH_MIN_STEPS 8`<br>`PATH_MAX_STEPS 60`<br>`MOVE_BASE_MS 120`<br>`MOVE_MS_PER_BIT 90`<br>`MOVE_MIN_MS 150`<br>`MOVE_MAX_MS 900`<br>`MOVE_JITTER 0.15`<br>`CONTROL_SPREAD_RATIO 0.3`<br>`CONTROL_SPREAD_MAX_PX 200`<br>`FINAL_APPROACH_MAX_PX 30`<br>`OVERSHOOT_MIN_DISTANCE_PX 300`<br>`OVERSHOOT_CHANCE 0.5`<br>`OVERSHOOT_RATIO 0.03–0.08`<br>`OVERSHOOT_MIN_PX 4`<br>`CORRECTION_STEPS 4`<br>`INNER_MARGIN_RATIO 0.2`<br>`EDGE_GUARD_PX 2`<br>`ARC_SAMPLES 64`<br>`PATH_DRAWS 12`<br>`DRAG_SLOWDOWN 1.3` |
| budget | `LEAD_END_MARGIN_MS 25`<br>`MOVE_FLOOR_MS 60`<br>`STEP_FLOOR_MS 8`<br>`BOX_TIMEOUT_MS 1000`<br>`TRIAL_TIMEOUT_MS 250`<br>`PROBE_TIMEOUT_MS 500`<br>`CARRY_END_MARGIN_MS 50`<br>`AFTER_ACTION_LOOKUP_MS 50` |
| typing | `KEY_MEDIAN_MS 120`<br>`KEY_SIGMA 0.4`<br>`KEY_MIN_MS 40`<br>`KEY_MAX_MS 450`<br>`KEY_HOLD_MS 30–90`<br>`BURST_KEYS 3–8`<br>`BURST_SPEEDUP 0.75`<br>`BURST_BREAK_MS 150–450`<br>`SPACE_PAUSE_MS 40–160`<br>`PUNCTUATION_PAUSE_MS 150–400`<br>`FIRST_KEY_DELAY_MS 100–250`<br>`KEY_FLOOR_MS 15`<br>`KEY_OVERHEAD_MS 8`<br>`KEY_TIMEOUT_MS 1000` |
| wheel | `WHEEL_NOTCH_PX 100`<br>`WHEEL_BURST_TICKS 2–6`<br>`WHEEL_TICK_FAST_MS 16`<br>`WHEEL_TICK_SLOW_MS 60`<br>`WHEEL_BURST_PAUSE_MS 120–350`<br>`WHEEL_MAX_TICKS 30`<br>`WHEEL_POLL_MS 30`<br>`WHEEL_SETTLE_MAX_MS 400`<br>`WHEEL_STABLE_MS 150`<br>`WHEEL_SETTLE_RESERVE_MS 90`<br>`WHEEL_READBACK_MS 40`<br>`WHEEL_READBACK_LOOKUP_MS 50`<br>`WHEEL_CALL_COST_MS 15`<br>`WHEEL_TICK_FLOOR_MS 8`<br>`WHEEL_APPROACH_LATE_MS 25`<br>`WHEEL_APPROACH_PLAN_MS 5`<br>`WHEEL_SPOT_BOX_PX 2` |

Note (change `ci-portability-fixes`): `WHEEL_APPROACH_READ_MS` (40) is gone.
The wheel now reads the visible area in `prepare`, before the ticks are
fitted, and hands it to the approach, so the fit sees the time that is really
left however slow the read. The path fills its window and ends up to one move
call past its deadline (0 to 25 ms in 16 wheel approaches), so the ticks are
fitted with `MOVE_FLOOR_MS + WHEEL_APPROACH_PLAN_MS + WHEEL_APPROACH_LATE_MS`
kept aside and the approach gets what they leave less
`WHEEL_APPROACH_LATE_MS`. Before, a window that held the floor and the ticks
moved the pointer and then sent no tick, because the refit after a late
approach fell below the floor (0 of 3 runs at 217 px with 285 ms left at the
lead, 4 of 4 after), and a read slower than 40 ms skipped every compressed
wheel.

## Data Flow

    generate: event ─→ render-input (plan line) + render-step (perform line)
              input-context: isFocused, nextOffsetMs (pure)
    run (recorded):
      rt.at ─→ [document check] ─→ plan.lead(deadline) ─→ pace ─→ ::step
              lead: CDP metrics ─→ box ─→ path (moves) ─→ box ─→ trial
                    | click-in + keys | wheel probe ─→ ticks ─→ poll
      inputN.perform ─→ arm? ─→ Patchright action (position | plain)
      every wait ─→ guard: race(failure, deadline)

## File Changes

All paths are under `src/script-generation/domain/` unless stated.

| File | Action | Description |
|---|---|---|
| `pointer-path-prelude.ts` | Create | Pure JS: ease, Bezier, arc length, steps, duration, inner point, overshoot, clamp, compression. |
| `typing-rhythm-prelude.ts` | Create | Pure JS: rhythm plan, compression, floor. |
| `wheel-plan-prelude.ts` | Create | Pure JS: tick plan, compression. |
| `wheel-probe-prelude.ts` | Create | Isolated-world probe functions: arm, read, state, release, page inspection. |
| `pointer-prelude.ts` | Create | Pointer state, metrics, approach, positioned action, carry. |
| `typing-prelude.ts` | Create | Click-in, clear, keys, check. Replaces `fillField`. |
| `wheel-prelude.ts` | Create | The wheel lead, through `createScrolling`. |
| `input-prelude.ts` | Create | `createInput`: the plan factories, `lead`/`perform`, windows, arming hand-off, `guard`. |
| `render-input.ts`, `input-context.ts` | Create | Plan lines; the pure click-in and next-offset rules. |
| `timing-prelude.ts` | Modify | `deriveSeed`, `inputRandom`, legacy draw advance. Remove `keyPause`, `KEY_DELAY_DIVISOR` and `fillField`. |
| `scroll-prelude.ts` | Modify | `createScrolling` exposes a generic arm/dispatch/read probe and a session helper. `scrollTo` reuses them. |
| `hover-prelude.ts` | Modify | Hover with an optional position. The warning is unchanged. |
| `script-prelude.ts`, `render-step.ts`, `generate-script.ts` | Modify | Wiring; `at(…, { input })`; perform lines. |
| `tests/fixtures/site/input-log*.html`, `tests/support/load-input-preludes.ts` | Create | The page's own listeners log moves, buttons, wheel and keys to `/__report`. Prelude loaders. |
| `tests/unit/script-generation/goldens/*` | Modify | Regenerated. |
| `README.md`, `SECURITY.md` | Modify | Human-like input; Input events, bounding boxes and isolated-world wheel reads only; typed values never printed. |

## Interfaces / Contracts

```js
createInput({ context, timing, scrolling, hovering, settling, failure, sleep, now })
// → click(l, o) dblclick(l, o) check(l, checked) hover(l) select(l, values)
//   fill(l, value, { isFocused }) scroll(page, chain, xy) drag(src, dst, { nextOffsetMs })
// plan: { lead(deadlineMs), perform(), setArming(shouldArm) }
rt.at(offsetMs, { isFollowUp, isPassive, input })
timing.inputRandom(planOrdinal, purpose) // () => [0,1)
```

## Testing Strategy

All tests are headless and follow strict TDD.

| Layer | What | How |
|---|---|---|
| Unit (pure) | Path, rhythm and wheel modules | Load the preludes with `new Function`, as `load-timing-prelude.ts` does, and inject `random`. Path: inner points strictly inside, over many seeds; not collinear; steps grow with distance; overshoot stays in the box; fixed draw count; clamped. Rhythm: the gap after a space or punctuation is above the median; compression; below the floor gives null. Wheel: the sum of deltas equals the distance; no tick exceeds the remainder; tick cap. |
| Unit (seed) | `timing-prelude` | A characterization array of the seed-7 waits, captured before the change. The same holds with human fills. Input streams are independent by ordinal and purpose. |
| Unit (runtime) | `runNodeModule` fakes, like `script-prelude-fill.test.ts`, with injected `now` and `sleep` | Lead before the marker; deadline kept; compress or skip. A moved box gives a plain action; a failed trial gives a plain action; a move that throws still acts. Arm after the approach and before the press; passive plans never arm. `failure` aborts the lead and `perform` at once. A secret value is absent from output. |
| Integration | Generated scripts against `input-log*.html` | Curved paths before click, hover, dblclick, check and drag (buttons held while carrying); select has no button events; an iframe point is in main-frame coordinates; the wheel on an inner list ends exact with the outer page unchanged; a non-wheel box; one keydown and keyup per character, exact value; drift ±100 ms; seed 7 gives equal logs twice in human mode, and seed 8 differs; replay-run-log's `traceSessions` shows no `Runtime.*`/`Console.*`. |
| E2E | `record-replay-roundtrip.test.ts` | The user types with `pressSequentially`. The fixture reports every `input`, so recorded and replayed reports still match. |

Changed tests:

- `script-prelude-fill.test.ts`: recorded mode now types.
- `timing-prelude.test.ts`: the key pause test is replaced.
- Goldens and `generate-script.test.ts` regexes.

## Threat Matrix

N/A: there is no routing, shell, subprocess, VCS or PR automation, executable classification or process boundary change. The child already exists.

Privacy and page-code limits are covered in decisions 6, 10 and 13.

## Spec reconciliation (design names win; fix in the reconciliation task)

- **Recorded-mode budget:**
  - Typing and wheel end at their own offset. The approach ends at its offset. Only the drag carry is bounded by the next offset.
  - The "last step uses natural rhythm" rule goes away.
  - The scenarios "Compression" and "Fallback" are rewritten around the gap before the fill.
- **"Navigation armed before the approach begins"** becomes: armed after the approach, before the first press.
- **"Non-wheel box: wheel events are sent"** becomes: no wheel or no progress; `scrollTo` gives the exact position, and the outer page does not move.
- **Visible area:** CDP only. The recorded display is not used, and a failed metrics read means no motion.

## Migration / Rollout

No migration: scripts regenerate before each replay. Release impact: a feature, covered by PR #22's unreleased 0.3.0 bump.

## Open Questions

- [x] Whether `Page.getLayoutMetrics` and a `trial` with a position add no `Runtime.enable`. Answered by the P1 pin (`input-protocol-pins.test.ts`): they add neither `Runtime` nor `Console`.
- [x] Whether Chromium cancels a wheel's smooth scroll on an instant `scrollTo`. Answered by the P1 pin: the isolated-world `scrollTo` after a smooth wheel ends exact, so the exact `scrollTo` is idempotent. Reopened by verify C2: `mouse.wheel` returns before Chromium applies a tick, so a tick sent just before the exact `scrollTo` could land after it. The finish now depends on the settle (reserved inside the recorded window) and on a read-back that applies `scrollTo` again when a late tick moved the element.
