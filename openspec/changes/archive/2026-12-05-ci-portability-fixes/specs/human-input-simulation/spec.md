# Delta for human-input-simulation

## ADDED Requirements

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
