# Design: ci-portability-fixes

Only the decisions that go beyond the proposal live here.

## Round 3: the wheel approach on a slow runner

### Root cause

A recorded wheel scroll spends its window in this order: arm the probe and
read the position and the visible area (`prepare`), fit the ticks with
`MOVE_FLOOR_MS + WHEEL_APPROACH_PLAN_MS + WHEEL_APPROACH_LATE_MS` kept aside,
glide the pointer to the spot with a deadline of `ticksEnd - span - LATE`, then
send the ticks. In a compressed window the fit leaves the approach exactly
`MOVE_FLOOR_MS + WHEEL_APPROACH_PLAN_MS` (65 ms measured: 68 to 95 ms in
headless runs on a Mac). `pointing.glide` answers null when what is left at
its own clock read is below `MOVE_FLOOR_MS`, and the wheel then returns
without a tick and without moving the pointer.

So the whole scroll hangs on a 5 ms margin (`WHEEL_APPROACH_PLAN_MS`) between
two clock reads that only planning separates. On a runner with a cold, busy
CPU (Windows CI) planning plus a garbage collection pause can take longer, and
the scroll sends nothing although the window held the ticks: one run of six.
`WHEEL_APPROACH_LATE_MS` has the same flaw: the last move call of the path ends
a frame late on this Mac, and a protocol call that takes longer on the runner
ends later.

### Decision

1. The approach is allowed to jump. `glide` takes `canJump`; when its window is
   below the floor of a motion it sends the one move that reaches the planned
   target instead of answering null. Ticks do not need a human-looking path,
   only a pointer over the spot, and a recorded window that cannot hold both
   gives the ticks priority. Without the option nothing changes for the other
   callers.
2. The approach reserve is measured. `prepare` times its protocol calls (the
   position read, the three of the visible area, the box) and divides by
   `WHEEL_PREPARE_CALLS`; the late end kept aside becomes
   `WHEEL_APPROACH_LATE_MS + callMs` (the last move is one such call).
3. A window that holds the ticks at their floor but not the approach floor no
   longer sends nothing: the ticks are fitted with `max(callMs,
   WHEEL_CALL_COST_MS)` kept aside, the glide gets a deadline of now and
   jumps, so a tick is sent whenever the plan's floor fits.

### Test assumption

The compressed-window integration test keeps its strongest assertion (a tick
in every run and an exact end): both are true on every runner now. Nothing was
loosened. The deterministic coverage is in the unit rig
(`wheel-prelude-slow-runner.test.ts`): planning that takes 20 and 45 ms, a
window below the approach floor and slow protocol calls, each of which sent no
tick (or compressed the ticks) before.

### Limit

Planning time on a cold CPU is not measured. A window that is within that cost
of the plan's floor can still move the pointer and then drop the ticks; the
reserve of a call is the best bound without a second clock. The pointer
moving for nothing is cosmetic, the exact `scrollTo` still ends the step.

## Round 4: a partial wheel instead of none

### Root cause

The fit was all or nothing: `fitWheel` answered null when every tick did not
fit with its call and gaps at the floor, and the scroll then sent no tick. On
a starved runner the probe and the reads eat the window, the room left drops
below the floor of the whole plan, and one run of six sends nothing
(`[true, true, false, true, true, true]` on Windows CI, reproduced locally
under a load average of 23 with the previous code). The failing runs come
from the fit: with the fit below, the same load gives a tick in every run.

### Decision

Degrade instead of going silent (owner decision). When the window cannot hold
every tick, `fitWheel` keeps the first ticks whose calls and floor gaps fit,
compressed into the time left, and the last one kept ends a burst. Nothing is
sent only when not even the call of one tick fits. The rest of the distance is
the exact `scrollTo`'s, which still ends the step on the goal.

A path is only worth its time with every tick: the glide is fitted with the
whole plan or not at all, and a partial wheel always jumps. The jump keeps
aside its call and the frame its move waits (`WHEEL_APPROACH_LATE_MS`), so a
move that runs a frame or two long still leaves the first tick inside the
window. After the move the ticks are fitted again to what is left; ticks never
start past the end of the ticks window. No sleep, retry or tolerance was added,
and the integration test still asserts a tick in every run and an exact end.
