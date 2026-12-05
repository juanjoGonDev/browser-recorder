# Delta for script-generation

## MODIFIED Requirements

### Requirement: Absolute-offset scheduling

In `recorded` mode each step MUST wait until its recorded `offsetMs` from script start before executing, so step duration is absorbed rather than accumulated. A step already late MUST run immediately. Human-input simulation MUST NOT delay any step past its offset: its motion runs inside the available time, compressed or replaced by the instant action as the `human-input-simulation` capability defines.
(Previously: the only scheduling behavior, with no mode and no simulation)

#### Scenario: Offset wait
- GIVEN steps at 0, 1000 and 1500 ms
- WHEN the script runs in recorded mode with a step 1 taking 400 ms
- THEN step 2 starts at about 1000 ms and step 3 at about 1500 ms (±100 ms)

#### Scenario: Late step
- GIVEN a step takes longer than the next offset
- WHEN it completes
- THEN the next step runs without extra delay

#### Scenario: Pointer motion does not delay the step
- GIVEN a click step at 1000 ms after a step that ended at 200 ms
- WHEN replayed in recorded mode
- THEN the pointer path finishes before 1000 ms and the click starts within ±100 ms of 1000 ms

### Requirement: Event-to-code mapping

Every event type MUST map to a Patchright call: reload to `page.reload`, back/forward to `goBack`/`goForward`, new tab to a new page variable, dialog to a registered handler, file input to `setInputFiles`, drag to `dragTo`. A `wait-for-url` follow-up MUST await a NEW main-frame navigation armed before the triggering action, matched on origin and pathname, not the current URL. Click, dblclick, hover, check, drag and select-option MUST first approach their target with simulated pointer motion; scroll MUST use wheel bursts finished by an isolated-world `scrollTo` that is read back and applied again when a late tick moved the element; fill MUST be typed key by key with the `fill` fallback, all as the `human-input-simulation` capability defines. The final action for each of these events MUST still be the same Patchright call as before, except a drag that approached with a position, which hovers the source at that position, holds the button through the carry and releases it in a `finally` (without a position it is the same `dragTo`).
(Previously: click, dblclick, hover, check, drag, select, scroll and fill mapped straight to their action with no approach, wheel or typing; `wait-for-url` could resolve against the already-current URL)

#### Scenario: Multi-tab
- GIVEN events on `page` and `page2`
- WHEN generated
- THEN steps for `page2` use the `page2` variable created at its new-tab event

#### Scenario: Unknown event type
- GIVEN a recording contains an unsupported event type
- WHEN generation runs
- THEN it fails with an error naming the type and index, and no file is written

#### Scenario: Scroll inside a shadow root
- GIVEN a recorded scroll whose locator resolves inside an open shadow root (nested roots and iframe hosts included)
- WHEN the script is replayed
- THEN the element ends at exactly the recorded scroll position, and no code runs in the page's main world (no page API call, no new global or property)

#### Scenario: Same-URL reload awaited
- GIVEN a click that triggers a delayed POST then a reload of the same URL, followed by `wait-for-url`
- WHEN replayed
- THEN the follow-up resolves only after that reload, and the POST was received by the server

#### Scenario: Cross-URL navigation awaited
- GIVEN a click navigating to a different path, followed by `wait-for-url`
- WHEN replayed
- THEN the follow-up resolves once that navigation commits

#### Scenario: Earlier navigation never satisfies
- GIVEN a navigation to the target path happened before the triggering action
- WHEN the action runs and triggers no navigation
- THEN the follow-up does not resolve from the earlier navigation

#### Scenario: Navigation armed before the action
- GIVEN an action whose navigation commits immediately
- WHEN replayed
- THEN the navigation is not missed and the follow-up resolves

#### Scenario: Missing navigation
- GIVEN the expected action navigation never arrives within the default wait
- WHEN replayed
- THEN the replay fails with an error naming the step

#### Scenario: Click navigation still armed with motion
- GIVEN a click with a pointer approach followed by `wait-for-url`
- WHEN replayed
- THEN the navigation is armed after the approach and before the first press, and is not missed

#### Scenario: Passive plans never arm
- GIVEN a scroll or hover step with simulated motion
- WHEN replayed
- THEN no navigation wait is armed for it

#### Scenario: Click-into-field decided at generation
- GIVEN a click on field F followed by a fill on F, and a Tab press followed by a fill
- WHEN generated
- THEN the output marks the fills as already focused, and generating twice is byte-identical

### Requirement: Timing environment contract

The generated script MUST read `BROWSER_RECORDER_TIMING` (`recorded` default; any other value MUST be treated as `recorded`), `BROWSER_RECORDER_HUMAN_DELAY` (`<min>-<max>`, default `250-900`) and optional `BROWSER_RECORDER_SEED`. The seed MUST also feed the separate simulation stream of the `human-input-simulation` capability. Output MUST stay byte-identical for the same `recording.json` regardless of these variables.
(Previously: the seed only fed the inter-step delay sequence)

#### Scenario: Unknown mode
- GIVEN `BROWSER_RECORDER_TIMING=banana`
- WHEN the script runs
- THEN it behaves as recorded mode

#### Scenario: Seed feeds both streams
- GIVEN `BROWSER_RECORDER_SEED=7`
- WHEN the script runs twice
- THEN the inter-step delays and the simulated input are each identical across the runs

### Requirement: Human timing mode

In `human` mode the script MUST wait a uniform random delay within the range after the previous step finishes, MUST NOT wait before the first step, and MUST NOT use absolute offsets. A recorded fill MUST be typed key by key with the skewed rhythm, bursts and pauses of the `human-input-simulation` capability (the range-scaled uniform per-key delay is replaced), and the field MUST end with the exact recorded value. Motion runs at natural duration and is part of the step, not of the inter-step delay. Sensitive values MUST NOT appear in any marker or output. With a seed, the delay sequence MUST be deterministic and equal to the one before this feature; without one it MAY vary.
(Previously: per-key random delay scaled from the range)

#### Scenario: Range respected
- GIVEN range `250-900` and a 4-step recording
- WHEN run in human mode
- THEN each of the 3 inter-step waits is between 250 and 900 ms

#### Scenario: First step
- GIVEN human mode
- WHEN the script starts
- THEN step 0 begins without an inter-step delay

#### Scenario: Typed fill
- GIVEN a fill with value `a"b\n€`
- WHEN replayed in human mode
- THEN keys are typed one by one and the field value equals the recorded value exactly

#### Scenario: Sensitive value
- GIVEN a fill marked sensitive
- WHEN replayed in human mode
- THEN the value appears in no stdout or stderr line

#### Scenario: Seeded determinism
- GIVEN `BROWSER_RECORDER_SEED=7`
- WHEN the script runs twice
- THEN both runs compute the same delay sequence

#### Scenario: Rhythm replaces the uniform delay
- GIVEN human mode, a fixed seed and a fill with a space in the middle
- WHEN replayed
- THEN key gaps are not uniform in the range-scaled interval and the gap after the space is longer than the median letter gap

### Requirement: Best-effort hover

A `hover` event MUST render as a call to a runtime helper that first approaches the target with simulated pointer motion, then tries the hover with a timeout of 2 s (named constant). If the hover cannot be performed (target missing, not visible, obscured, detached, timeout) the helper MUST print `::warn <JSON string>` on stdout naming the step index and the reason, and MUST continue. Motion MUST NOT itself cause a warning or a failure. A skipped hover MUST NOT fail the script, including when it is the last step. Click, dblclick, check, fill, select and drag MUST keep strict behavior (default Patchright timeout, failure stops the script). Output stays deterministic and no code runs in the page.
(Previously: the helper tried the hover directly, with no pointer approach)

#### Scenario: Hover obscured by a modal
- GIVEN a hover step on an element covered by an open modal
- WHEN replayed
- THEN a `::warn` naming that step is printed within about 2 s, the next step runs and the script ends with `::done`

#### Scenario: Hover target missing
- GIVEN a hover step whose locator matches nothing
- WHEN replayed
- THEN a `::warn` naming that step is printed and the script continues

#### Scenario: Hover that works
- GIVEN a hover step on a visible, unobstructed element
- WHEN replayed
- THEN the pointer moves along a path into the element, the hover is performed and no `::warn` is printed

#### Scenario: CSS menu hover still performed
- GIVEN a hover on a `:hover` menu followed by a click on a revealed item
- WHEN replayed
- THEN the hover is performed and the click succeeds

#### Scenario: Skipped hover as last step
- GIVEN a skipped hover is the final step
- WHEN replayed
- THEN exit code is 0 after `::warn` and `::done`

#### Scenario: Click strictness unchanged
- GIVEN a click on an obscured or missing element
- WHEN replayed
- THEN the script fails with `::error` naming the step, as before

#### Scenario: Hover moves first
- GIVEN a hover on a visible element
- WHEN replayed
- THEN a multi-point `mousemove` path ends inside the element before the hover is reported done

### Requirement: Only navigating actions arm the navigation log

A replayed step MUST re-arm the navigation log only when it can start a main-frame navigation, and only the log of the page it acts on, so a step on one tab never hides a navigation that another tab made. A step that cannot (`scroll` and `hover`) MUST NOT re-arm it, so a `wait-for-url` that follows still sees a navigation committed since the last navigating step. Follow-up steps (`wait-for-url`, `dialog`, `set-input-files`) keep not arming. A tab the person opens acts on no page that exists yet, so its step MUST NOT re-arm any log either; it keeps its pause. Every other step kind keeps arming the log of its own page, because it may submit, click through or otherwise navigate; an input step arms it right before its first acting event, as the `human-input-simulation` capability defines.
(Previously: every other step kind re-armed the log of every page at once, a tab the person opened included)

#### Scenario: Scroll between a click and a late wait-for-url
- GIVEN a click that triggers a page-initiated navigation, a scroll recorded after it, and a `wait-for-url` for that navigation
- WHEN the script is replayed and the navigation commits before the wait starts
- THEN the scroll does not re-arm the log and the wait resolves instead of timing out

#### Scenario: Hover between a click and a late wait-for-url
- GIVEN a click that triggers a page-initiated navigation, a hover recorded after it, and a `wait-for-url` for that navigation
- WHEN the script is replayed and the navigation commits before the wait starts
- THEN the hover does not re-arm the log and the wait resolves instead of timing out

#### Scenario: A click still arms
- GIVEN a navigation committed before a click, followed by a `wait-for-url`
- WHEN the script is replayed
- THEN the click re-arms the log, the earlier navigation does not satisfy the wait, and the step fails naming the step after its timeout

#### Scenario: A tab the person opens between a navigation and its wait
- GIVEN a page that has navigated on its own, then a tab the person opens, then a `wait-for-url` on the first page for that navigation
- WHEN the script is replayed
- THEN the step of the new tab is rendered passive, re-arms no log, and the wait resolves

#### Scenario: An action on another tab
- GIVEN a navigation committed on one page, then a click on a second page, then a `wait-for-url` on the first page for that navigation
- WHEN the script is replayed
- THEN the click re-arms only the log of the second page and the wait on the first page resolves
