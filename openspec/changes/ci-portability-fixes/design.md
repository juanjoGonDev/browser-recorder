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
2. The approach reserve is measured. `prepare` times its protocol calls and
   keeps the cost of one call; the late allowance of the path becomes
   `WHEEL_APPROACH_LATE_MS` plus that cost (the last move is one such call).
3. A window that holds the ticks at their floor but not the approach floor no
   longer sends nothing: the wheel jumps (one call, counted at its measured
   cost) and sends the ticks, so a tick is sent whenever the plan's floor fits.
