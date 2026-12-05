# Human input simulation Specification

## Purpose

During replay, the generated script points, scrolls and types the way a person does, using only Patchright input events. It never fails a step because of motion and never delays a step past its recorded offset. Exact numbers (step counts, delay ranges, overshoot, compression floor, margins, polling bounds) belong to the design and MUST be named tunable constants; this spec fixes behavior only.

## Requirements

### Requirement: Pointer approach before pointer actions

Before a click, dblclick, hover, check or drag step acts, the script MUST move the page's pointer along a curved, eased, multi-point path ending at a point inside the target's bounding box, using `mouse.move` events only. The path MUST be scaled to the distance (short moves use fewer points and less time) and long moves MAY overshoot the target and return. The end point MUST be an inner point of the box, not the exact centre by default and never on its border. The same Patchright call as before MUST then perform the action, so strictness, retries and actionability checks are unchanged; a drag that approached with a position is performed as a hover on the source at that position, the button down, the carry, a hover on the destination and the button up in a `finally`, and a drag without a position is the same `dragTo` as before. A `select-option` step MUST get the approach only and MUST NOT click, because the native popup is not drivable. A drag MUST approach the source, then carry the pointer to the destination along a path with the button held.

#### Scenario: Click is preceded by a curved path
- GIVEN a visible button and a page whose last pointer point is far from it
- WHEN a click step runs
- THEN the page logs several `mousemove` events whose points are not collinear, the last one inside the button's box, and then one click on the button

#### Scenario: Dblclick, hover and check
- GIVEN a dblclick, a hover and a check step on visible targets
- WHEN each runs
- THEN each is preceded by a multi-point `mousemove` path ending inside its target and is then performed by its usual call

#### Scenario: Drag approaches and carries
- GIVEN a drag step from a source to a destination
- WHEN it runs
- THEN the pointer first approaches the source, then moves along a multi-point path to the destination while the button is held, and the drop lands on the destination

#### Scenario: Select-option approach only
- GIVEN a select-option step on a visible `select`
- WHEN it runs
- THEN the pointer approaches the element, no mouse button event is sent, and the option is chosen by the usual call

#### Scenario: Short move uses a short path
- GIVEN the pointer already a few pixels from the target
- WHEN a click step runs
- THEN the path has fewer points than for a cross-page move

#### Scenario: Inner point
- GIVEN a target box of known size
- WHEN many seeds are tried
- THEN every end point lies strictly inside the box and the points are not all the centre

### Requirement: Per-page pointer position

The script MUST keep the last pointer point per page in Node and MUST start each approach from it. On a page with no previous point, the first move MUST start from a random visible point derived from the CDP `Page.getLayoutMetrics` layout viewport (not page code, not `page.viewportSize()`, which is null with `viewport: null`, and not the recorded display, whose size includes the browser frame), and MUST stay inside the visible area. If the metrics cannot be read, no motion MUST run and the existing action runs. A page opened later (new tab or popup) MUST have its own state and MUST NOT inherit another page's point.

#### Scenario: Second step starts where the first ended
- GIVEN two consecutive click steps on one page
- WHEN they run
- THEN the first logged point of step 2's path is the last point of step 1's action, not a fresh random point

#### Scenario: First move
- GIVEN a page with no previous point
- WHEN the first pointer step runs
- THEN the path starts at a point inside the visible area and is not the target

#### Scenario: Pages are independent
- GIVEN steps on `page` and then on `page2` opened by a new-tab event
- WHEN the first step on `page2` runs
- THEN its path starts from a fresh visible point of `page2`, not from the last point of `page`

#### Scenario: Viewport size is null
- GIVEN the browser launched with `viewport: null`
- WHEN the first move is computed
- THEN it still succeeds and uses no page-world code

#### Scenario: Metrics unreadable
- GIVEN a page whose layout metrics cannot be read
- WHEN a pointer step runs
- THEN no motion is attempted and the existing action runs

### Requirement: Targets inside iframes

For a target inside an iframe, including nested and cross-origin ones, the script MUST compute the approach and the final point in main-frame coordinates (the bounding box Patchright reports) and the same pointer state MUST be shared with the main frame of that page.

#### Scenario: Click inside an iframe
- GIVEN a button inside an iframe offset from the page origin
- WHEN a click step runs
- THEN the logged path ends inside the button's box in main-frame coordinates and the click lands on it

#### Scenario: Frame and main frame share the pointer
- GIVEN a click inside an iframe followed by a click in the main frame
- WHEN they run
- THEN the second path starts at the point where the first action ended

### Requirement: Moving or covered targets

Just before acting, the script MUST re-measure the target's box. It MUST pass the chosen point to the action as its position only if that point is still inside the fresh box, and otherwise MUST fall back to the existing action without a position. A box that cannot be measured (missing, detached, hidden) MUST skip the motion and run the existing action. Motion MUST NOT fail a step on its own, and the strict or best-effort semantics of the existing action MUST remain exactly as before.

#### Scenario: Target moved during the approach
- GIVEN a target that moves so the chosen point falls outside its fresh box
- WHEN the click step runs
- THEN the click uses no position, lands on the element, and the step succeeds

#### Scenario: Target still in place
- GIVEN a target whose box is unchanged
- WHEN the click step runs
- THEN the click lands at the chosen inner point

#### Scenario: Covered target keeps strict failure
- GIVEN a click on an element covered by a modal that never closes
- WHEN replayed
- THEN the step fails with `::error` naming it, exactly as without motion

#### Scenario: Unmeasurable target
- GIVEN a target whose box cannot be measured
- WHEN the step runs
- THEN no motion is attempted, the existing action runs and its outcome is unchanged

#### Scenario: Motion error is swallowed
- GIVEN a pointer call that throws during the approach
- WHEN the step runs
- THEN the existing action still runs and the step is not failed by the motion

### Requirement: Wheel scroll

A recorded scroll step MUST move the pointer over a point where the wheel reaches the target (or its scrolling area) and then scroll with eased `mouse.wheel` bursts. Each tick MUST NOT exceed the remaining distance to the recorded position, so scrolling never chains into an outer scroller beyond it. Wheel has no completion signal and returns before the browser applies a tick, so the script MUST poll the scroll position in the existing isolated world, bounded in time, and in a recorded window MUST end the ticks early enough for the last one to land before the deadline; when the wheel does not fit with that margin it MUST be skipped. When no point of the target's visible box qualifies, or the wheel makes no progress, no wheel events MUST be sent or they MUST stop, and the outer page MUST stay unchanged. In every case the script MUST finish with the existing isolated-world `scrollTo` and, after a wheel, MUST read the position back, looking the element up for no more than a short bound of its own, and apply it again when a late tick moved it, so the element ends at exactly the recorded position. A wheel that brought the element to the recorded position counts the step as done even when the page then removed the element in response to the scroll; an element that was gone before that position was reached MUST keep the strict failure of the plain `scrollTo`. The ticks MUST account for the time each `mouse.wheel` call takes, so a recorded wheel does not drop its last tick. A scroller whose offset runs from minus its extent to zero (right to left, a vertical-rl flow, a reversed flex direction, or a page whose body flows that way) MUST be wheeled toward a goal below zero as well. No code MUST run in the page's main world.

#### Scenario: Wheel reaches the position
- GIVEN a scrollable list and a recorded scroll to y=900
- WHEN the step runs
- THEN the page logs several `wheel` events with eased deltas and the element ends at y=900

#### Scenario: Non-wheel box finished by scrollTo
- GIVEN a scroll target on which no point qualifies for the wheel, or on which the wheel makes no progress
- WHEN the step runs
- THEN no wheel is sent or it stops, `scrollTo` gives the exact recorded position and the outer page does not move

#### Scenario: No overshoot into outer scroller
- GIVEN an inner scroller one burst from its end inside a scrollable page
- WHEN the step runs
- THEN the outer page's scroll position is unchanged

#### Scenario: Late tick
- GIVEN a wheel tick that the browser applies after its call returned, near the end of a recorded window
- WHEN the step runs
- THEN the element still ends at exactly the recorded position

#### Scenario: Bounded wait
- GIVEN a wheel that never changes the position
- WHEN the step runs
- THEN polling stops at its bound and `scrollTo` finishes the move

#### Scenario: Element removed once the wheel reached the position
- GIVEN a list that the page removes as soon as it reaches the recorded position, and a wheel that brings it there
- WHEN the step runs
- THEN the step counts as done without waiting for the element timeout, no failure is reported and the next step stays on its offset

#### Scenario: Element gone before the position was reached
- GIVEN a list that the page removes on its first scroll, before it reached the recorded position
- WHEN the step runs
- THEN the plain `scrollTo` fails the step as it does without a wheel, after the element timeout

#### Scenario: Read-back of a removed element
- GIVEN a list that the page removes after the exact `scrollTo` and before the read-back, in a recorded window
- WHEN the step runs
- THEN the read-back waits only its own short bound, and every later step stays within ±100 ms of its offset

#### Scenario: Scroller that starts below zero
- GIVEN a page whose body flows right to left, a column-reverse box and a row-reverse box, each at its start, and a recorded scroll below zero on each
- WHEN replayed
- THEN wheel events are sent toward the goal and each ends exactly on it

#### Scenario: Shadow root target
- GIVEN a recorded scroll inside an open shadow root
- WHEN replayed
- THEN the element ends at exactly the recorded position and no page main-world code ran

### Requirement: Key-by-key typing

A recorded fill MUST be typed one key per character with skewed per-key delays, bursts, and longer pauses after spaces and punctuation, in both `recorded` and `human` modes. Before typing, the script MUST focus the field with a motion click, unless the previous action step focused it already: the previous action step is a click on the same target, or a Tab press. The field MUST end with the exact recorded value, including characters that cannot be typed as a key. If the field cannot be typed (for example, it is not editable by keys, or a key call throws), the script MUST fall back to the existing `fill`. The password value, and every typed value, MUST appear in no stdout, stderr or marker that the input runtime writes, sensitive or not; the page address in the `::nav`, `::request` and `::block` markers, and the page evidence, belong to the page, which may put a typed value in a path, and the run log blanks typed values in addresses (SECURITY.md). Every replay MUST run with `DEBUG` and `DEBUG_FILE` cleared, so the engine's own call log prints no typed key. A line break of a recorded value MUST be pressed as Shift+Enter only in a field that has lines (a textarea or a contenteditable host); in a single-line input it is left to the closing fill. Every key that goes down MUST come up again, the last key of a recorded window too. A field that every key reached and that the page then removed, or left by navigating (a one-time code that submits itself), MUST count as filled, as it does for a plain `fill`; a field that went away before every key went in MUST keep the strict failure of the closing `fill`. A field recorded as a password MUST follow the same key-by-key rhythm and the same privacy guarantees.

#### Scenario: One key event per character
- GIVEN a fill with value `hola mundo`
- WHEN replayed in recorded mode
- THEN the page receives one keydown and one keyup per character, the last character included, and the field ends with `hola mundo`

#### Scenario: Exact value with special characters
- GIVEN a fill with value `a"b\n€`
- WHEN replayed in either mode
- THEN the field value equals the recorded value exactly

#### Scenario: Pauses after punctuation
- GIVEN a value with a space and a period in the middle
- WHEN typed with a fixed seed
- THEN the gaps after those characters are longer than the median gap of the letters around them

#### Scenario: Click into the field first
- GIVEN a fill whose previous action step is not a click on the same target
- WHEN it runs
- THEN a motion click focuses the field before the first key

#### Scenario: Skip the click after a click on the same target
- GIVEN a click on field F immediately followed by a fill on F
- WHEN replayed
- THEN no extra click is sent before the keys

#### Scenario: Skip the click after Tab
- GIVEN a Tab press followed by a fill
- WHEN replayed
- THEN no extra click is sent before the keys

#### Scenario: Fill fallback
- GIVEN a field on which key typing leaves a different value or throws
- WHEN the step runs
- THEN the script falls back to `fill` and the field ends with the recorded value

#### Scenario: Password privacy
- GIVEN a password field filled with `s3cret-Value`
- WHEN replayed in either mode
- THEN the value appears in no stdout or stderr line, marker, or evidence file

#### Scenario: Field that submits itself on its last key
- GIVEN a fill of `123456` into a field whose page navigates, or removes the field, once it holds six characters
- WHEN replayed in either mode
- THEN the step counts as done without waiting for the timeout of the strict `fill`, no failure is reported and the next step stays on its offset

#### Scenario: Popup that closes itself on its last key
- GIVEN a fill of `123456` into a field of a popup that closes itself once it holds six characters, so the call of the last key or the read after it fails because the page is closed
- WHEN replayed in either mode
- THEN the step counts as done, no failure is reported, and a page that closed before the last key went in still fails the step

#### Scenario: Field gone before typing ended
- GIVEN a field that the page removes before the last key went in, or a typing that stopped at its deadline before the page removed the field
- WHEN the step runs
- THEN the closing `fill` fails the step as it does without typing

#### Scenario: Debug log cleared for every replay
- GIVEN `DEBUG` or `DEBUG_FILE` set in the environment of the application, in any letter case
- WHEN a replay starts, with or without a certificate
- THEN the script runs with both blanked, every other variable unchanged

#### Scenario: Line break by kind of field
- GIVEN a fill of `a\nb` into a contenteditable, and the same fill into a single-line input inside a form
- WHEN replayed in either mode
- THEN the contenteditable gets one Shift+Enter and ends with `a\nb`, while the input gets no Enter chord, its form is not submitted and the closing `fill` ends the value

### Requirement: Recorded-mode budget

In `recorded` mode, the script MUST NOT delay any step past its recorded offset because of simulation. Typing and wheel scrolling MUST be planned to end at their own step's offset (capture stamps a fill with the offset of its last keystroke and a scroll with the offset of its last scroll event, so the motion starts earlier and finishes at the stamp), and the pointer approach at its step's offset minus a small margin. The step MUST NOT wait for any lead past its offset: on a slow page, what is left of a lead cut there MAY run on after the marker, and the step's strict action MUST wait for it, so the action never overlaps its own motion; that wait stays inside the ±100 ms tolerance. A replay failure that this rest of a lead meets MUST end the step before it arms the navigation wait or sends anything. Only a drag's carry, which capture stamps at the drop, is planned past the offset: it is bounded by the next step's offset minus a small margin. When the available time is shorter than the natural duration, the script MUST compress the motion proportionally down to a minimum. When even the minimum does not fit, the script MUST run the existing instant action (direct action, `fill`, `scrollTo`) for that step. Every lookup a lead makes for its target (the element, its frames and its box) MUST be bounded by what is left before the lead's deadline and MUST end at once when the replay fails, so a target that is not there yet delays nothing; a key call keeps at least its hold and its own round trips, so the key it pressed always comes up again. When the window is below the floor of any motion, the lead is skipped. Step markers and error attribution MUST stay as before: a marker is never printed early, so a failure raised while a lead runs ahead of the marker is attributed to the previous step (to no step for the first one), and every strict action after the marker is attributed to its own step. The ±100 ms tolerance MUST hold.

#### Scenario: Step stays on its offset
- GIVEN steps at 0, 1000 and 1500 ms with pointer actions
- WHEN replayed in recorded mode
- THEN every step starts within ±100 ms of its offset

#### Scenario: Late target
- GIVEN a scroll, click or fill (with a click-in, or into a field already focused whose clear has to read it) whose target appears long after the step's offset
- WHEN replayed in recorded mode
- THEN the lead gives up at its deadline, the marker is printed within ±100 ms of the offset and the strict action waits for the target after the marker

#### Scenario: Failure during a lead
- GIVEN a block or another replay failure that arrives while a lead waits or types
- WHEN it is raised
- THEN the step aborts at once, no further key, move or wheel tick is sent, and the error names the previous step

#### Scenario: Rest of a cut lead
- GIVEN a click whose pointer approach does not fit its window, because every pointer move of the page is slow
- WHEN replayed in recorded mode
- THEN the marker is printed within ±100 ms of the offset, the rest of the approach runs on after it, and the click follows that rest

#### Scenario: Failure during the rest of a cut lead
- GIVEN such a rest of an approach, and a replay failure that arrives while it runs, after the marker
- WHEN it is raised
- THEN the step aborts without arming the navigation wait, and the page receives no press, no click, no key and no wheel tick of the step after the failure

#### Scenario: Compression of a pointer approach
- GIVEN an approach whose gap since the previous step is shorter than its natural duration and whose moves are slow to send
- WHEN replayed in recorded mode
- THEN the late moves are skipped, the last one still lands on the target and the step starts within ±100 ms of its offset

#### Scenario: Compression
- GIVEN a fill of a long value whose gap since the previous step is shorter than its natural typing time
- WHEN replayed in recorded mode
- THEN typing starts as early as the gap allows, finishes at the fill's offset, with a faster rhythm than the natural one, and the value is exact

#### Scenario: Fallback to the instant action
- GIVEN a fill whose gap since the previous step is too short for the minimum rhythm
- WHEN replayed in recorded mode
- THEN no keys are typed, the existing instant fill runs and the step starts within ±100 ms of its offset

#### Scenario: Pointer fallback
- GIVEN two clicks 10 ms apart
- WHEN replayed in recorded mode
- THEN no step is delayed, and the click runs without a long path

#### Scenario: Drag carry bounded by the next step
- GIVEN a drag followed by a step shortly after
- WHEN replayed in recorded mode
- THEN the carry finishes before the next step's offset minus the margin and the button is released

#### Scenario: Already late step
- GIVEN a step already past its offset
- WHEN it runs
- THEN it runs the instant action without any added motion time

### Requirement: Human mode adds natural duration

In `human` mode the script MUST perform every approach, wheel burst and typed fill at its natural duration, with no compression and no instant fallback because of budget. The inter-step delay of the human timing mode MUST be unchanged and MUST still be waited after the previous step finishes. Motion time is part of the step, not of the inter-step delay.

#### Scenario: Natural duration
- GIVEN human mode and a recording with a long fill
- WHEN replayed
- THEN the fill takes its natural typing time, and the step markers show the elapsed time increased accordingly

#### Scenario: Inter-step delay unchanged
- GIVEN human mode with range `250-900`
- WHEN replayed
- THEN each inter-step wait is within the range, after the previous step including its motion has finished

### Requirement: Determinism under seed

The script MUST draw all simulation randomness (paths, inner points, first points, delays, pauses) from its own pseudo-random stream, derived from `BROWSER_RECORDER_SEED` and separate from the stream that draws the inter-step delays. With the same seed and recording, the same simulation inputs MUST be produced across runs, and the existing inter-step delay sequence for a given seed MUST be identical to the sequence before this feature. Without a seed, the stream MAY vary. Sensitive data MUST NOT influence the stream.

#### Scenario: Same seed, same input
- GIVEN `BROWSER_RECORDER_SEED=7` and a recording with clicks and a fill
- WHEN replayed twice against a logging fixture
- THEN both runs log the same point sequence and the same key delays

#### Scenario: Different seed
- GIVEN seeds 7 and 8
- WHEN replayed
- THEN the logged paths differ

#### Scenario: Inter-step delays preserved
- GIVEN `BROWSER_RECORDER_SEED=7` in human mode
- WHEN the inter-step delay sequence is computed
- THEN it equals the sequence produced before this feature, whatever the recording's step types

#### Scenario: No seed
- GIVEN no seed
- WHEN the script runs
- THEN it runs and the simulation MAY vary between runs

### Requirement: No page-world code and no new dependency

The simulation MUST use only Patchright bounding boxes, Input events (`mouse`, `keyboard`) and the existing isolated world. It MUST NOT evaluate code in the page's main world, add scripts or listeners to the page, enable `Runtime` or `Console`, change fingerprints or evade detection, and MUST NOT add a package or an import other than `patchright` and `node:` builtins. It MUST add no marker and MUST NOT change the `replay-run-log` markers or the evidence written on failure. The generated output MUST stay byte-identical for the same `recording.json` regardless of environment variables.

#### Scenario: No page code
- GIVEN the generated script
- WHEN inspected and replayed
- THEN it evaluates no code in the page's main world and enables neither `Runtime` nor `Console`

#### Scenario: Imports unchanged
- GIVEN the generated script
- WHEN parsed
- THEN it imports nothing but `patchright` and `node:` builtins, and `package.json` has no new dependency

#### Scenario: Markers unchanged
- GIVEN a recording replayed with simulation active
- WHEN stdout is read
- THEN it contains the same marker kinds as without simulation and none new

#### Scenario: Failure evidence unchanged
- GIVEN `BROWSER_RECORDER_RUN_DIR` set and a step that fails after a pointer approach
- WHEN the script exits
- THEN the evidence files are written as for any failing step and `::error` names the step

#### Scenario: Deterministic output
- GIVEN the same `recording.json`
- WHEN generated twice, with different environment variables set at run time
- THEN the outputs are byte-identical

### Requirement: Wheel position reached by a late tick

A recorded wheel whose every tick was sent toward the recorded position MUST
count as having brought the element there when its settle ended short of that
point while the element was still in the page and still had room to move on
toward it: a tick is then still on its way. The closing `scrollTo` MUST then
look the element up for no more than the read-back's short bound, and an
element the page removed in the meantime MUST count the step as done. An
element the page removed before the settle ended short of the position, or one
that stopped at the end of its extent, MUST keep the strict failure of the
plain `scrollTo`.

#### Scenario: Last tick lands after the settle and the page removes the list

- GIVEN a recorded scroll of a list that the page removes as soon as it
  reaches the recorded position, and a page that applies the tick reaching it
  only after the settle of the recorded window
- WHEN the step runs
- THEN no failure is reported, the step does not wait for the element timeout
  and the next step stays within ±100 ms of its offset

#### Scenario: List removed while the last tick was on its way

- GIVEN a recorded scroll whose last tick was still on its way when the settle
  ended, and a list the page had already removed short of the recorded position
- WHEN the step runs
- THEN the plain `scrollTo` fails the step as it does without a wheel

#### Scenario: List at the end of its extent

- GIVEN a recorded scroll whose ticks were all sent and a list that stopped at
  the end of its extent short of the recorded position, then was removed
- WHEN the step runs
- THEN the plain `scrollTo` fails the step as it does without a wheel
