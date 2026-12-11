# Delta for automation-workflows: pick-first and repeat

## ADDED Requirements

### Requirement: Candidate checks

A candidate check MUST use the contract's predicate shapes read from one candidate element instead of a target: `element` (exists, visible, hidden, enabled, disabled), `text` (source, operator, value, isCaseSensitive), `number` (source, comparison, value) and `date` (source, formats, range), and `not`, `all` and `any` of other checks within the contract's depth and group limits. Values MAY be input references. A check MUST NOT hold `url`, `count`, `some` or `input-is-true`.

#### Scenario: Date check on an attribute
- GIVEN a check that the `data-date` attribute, read with format `iso`, is on or after input `from`
- WHEN a candidate has `data-date="2027-01-15"` and `from` is 2027-01-14
- THEN the candidate satisfies the check

### Requirement: Some predicate

The predicate `{ kind: 'some', target, where, maxCandidates }` MUST be true when at least one of the first `maxCandidates` elements the target matches, in document order, satisfies `where`. Its target MUST have `nth` null. `maxCandidates` MUST be an integer from 1 to 500, 100 when omitted. It MUST follow the contract's bounded observation. When the window ends with no match and every scanned candidate was unreadable for a number or date check, it MUST fail the run as a technical error naming the step and the formats tried; zero candidates or readable candidates without a match MUST be false.

#### Scenario: No slot this month
- GIVEN an `if` whose condition is `some` slot on or after `from`
- WHEN the page shows only earlier slots
- THEN the condition is false after its window and the else branch runs

#### Scenario: Wrong format is an error
- GIVEN a `some` check reading dates with format `dd/MM/yyyy` from cells that show `January 15`
- WHEN the window ends
- THEN the run fails at that step saying no candidate had a readable date

### Requirement: Pick-first step

A `pick-first` step MUST hold a target with `nth` null, a candidate check `where`, an action `{ kind: 'click' }` (a left click without modifiers) or `{ kind: 'fill', value }` with any fill value, `windowMs` from 0 to 60000 (5000 when omitted), `maxCandidates` from 1 to 500 (100 when omitted) and `ifNone` `fail` or `skip` (`fail` when omitted). It MUST scan as `some` does until a candidate matches or the window ends, act on the first matching candidate, and check that candidate again just before acting: if it no longer matches it MUST scan once more, and a second change MUST fail the run. When no candidate matches, `fail` MUST end the run with the not-found outcome and `skip` MUST mark the step skipped and continue. When more candidates exist than `maxCandidates` and none of the scanned ones matched, the run MUST warn that only the first `maxCandidates` were checked. A click picked this way MUST arm navigation and open tabs exactly as a recorded click does.

#### Scenario: First slot on or after the date
- GIVEN slots dated 2027-01-12, 2027-01-15 and 2027-01-16 and `from` = 2027-01-14
- WHEN the pick-first step runs
- THEN the 2027-01-15 slot is clicked and the progress reports position 2 of 2 scanned

#### Scenario: Nothing matches
- GIVEN only slots before `from` and `ifNone` = `fail`
- WHEN the window ends
- THEN the run ends with the not-found outcome at that step

#### Scenario: Optional pick
- GIVEN the same page and `ifNone` = `skip`
- WHEN the window ends
- THEN the step is reported skipped and the next step runs

#### Scenario: Page re-renders while picking
- GIVEN a page that replaces the matching slot twice right after it is chosen
- WHEN the pick-first step acts
- THEN the run fails saying the candidates changed while picking

### Requirement: Repeat step

A `repeat` step MUST hold an `until` condition (the contract's condition: predicate and window), `maxIterations` from 1 to 100 (12 when omitted), `ifExhausted` `fail` or `continue` (`fail` when omitted) and a `body` of 1 to 50 steps counted in run order. It MUST evaluate `until` before every iteration and once more after the last; when it holds the loop MUST end; otherwise it MUST run the body, at most `maxIterations` times. When the loop ends because `until` held before the first iteration, the body MUST be reported skipped. When `until` never held, `fail` MUST end the run with the not-found outcome and `continue` MUST warn and go on. `maxIterations` times the `until` window MUST NOT exceed 600000 ms. A repeat MUST NOT hold another repeat; its body MUST NOT hold `page-opened`, `page-closed`, `dialog` or `set-input-files` steps; an `if` and a `pick-first` inside a body are allowed, and nesting of `if` and `repeat` together MUST stay within the contract's depth of 4. A recording holding a `repeat` or a `pick-first` MUST be written with `schemaVersion` 3.

#### Scenario: Paging months
- GIVEN a repeat until `some` slot on or after `from`, whose body clicks "Next month", and a first slot two months ahead
- WHEN it runs
- THEN "Next month" is clicked twice and the loop ends

#### Scenario: Already there
- GIVEN the same repeat on a page that already shows a matching slot
- WHEN it runs
- THEN the body is reported skipped and nothing is clicked

#### Scenario: Exhausted
- GIVEN `maxIterations` 3 and no matching slot within three pages
- WHEN it runs
- THEN "Next month" is clicked three times and the run ends with the not-found outcome at the repeat

#### Scenario: Too much waiting
- GIVEN `maxIterations` 100 and an `until` window of 10000 ms
- WHEN the recording is loaded
- THEN loading fails with a message naming the repeat and the 600000 ms budget

### Requirement: Not-found outcome

A run that ends because a `pick-first` found nothing with `ifNone` = `fail`, or because a `repeat` was exhausted with `ifExhausted` = `fail`, MUST be a failed run with a reason `none-found` or `exhausted` and the step's number, kept apart from technical errors. The generated script MUST print `::none <step> <reason>` and exit with code 3; a technical error MUST still exit 1.

#### Scenario: Hand run without a slot
- GIVEN the cookbook script and a `from` beyond every slot
- WHEN it runs by hand
- THEN it prints `::none` with the repeat's number and `exhausted`, and exits 3

### Requirement: Iteration timing and progress

Each iteration MUST replay the body's recorded pauses from the repeat's own offset; the time spent evaluating `until`, `some` and the pick-first scan MUST NOT be charged to later steps; after a repeat the schedule MUST move on to the block's last recorded offset, as after an `if`. Human timing MUST keep its own pauses. The script MUST print `::iter <step> <n> <first> <last>` when iteration n starts and `::pick <step> <position> <scanned>` when a candidate is chosen. The progress state MUST reset the body's steps to pending at each iteration, count iterations on the repeat, keep the picked position on the pick-first step, never mark a step done that did not run in its last iteration, and keep unexecuted steps pending on cancellation. The TUI replay screen, the CLI and the run log MUST show the iteration count (`repeat 3/12`), the picked position (`picked 2 of 31`) and the not-found reason.

#### Scenario: Second iteration
- GIVEN a repeat at step 4 whose body is steps 5 and 6
- WHEN `::iter 4 2 5 6` arrives after the first iteration finished
- THEN steps 5 and 6 are pending again and step 4 shows iteration 2

#### Scenario: Cancelled in a loop
- GIVEN a replay cancelled while step 5 runs in iteration 3
- WHEN the run settles
- THEN step 6 is pending, not done
