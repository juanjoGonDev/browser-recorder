# Proposal: pick-first-matching and bounded repeat

## Intent

Booking pages show dates in many ways: a month grid of day buttons, a list of
slot cards, a strip of "next 7 days", a native date input. "Book the first
appointment on or after a date" needs two things no recording can do today:
choose one element among many by what it shows (the first slot whose date is on
or after the input date), and keep paging (click "next month") until such a
slot exists, a bounded number of times. Add a `pick-first` step, a `some`
predicate and a `repeat` step whose loop stops when a condition holds.

This is slice 2 of 3 of the owner's "parameters, date pickers and loops" plan
(see `recording-inputs`), and the "bounded loops" item of PR #23's follow-ups
(tasks 6.1), built on the conditions contract (PR #29) and typed inputs
(`recording-inputs`).

## Scope

In:

- `pick-first` step: among the elements matching a target, act on the first,
  in document order, that satisfies a candidate check; the action is a click
  or a fill (any fill value, inputs included). Bounded window, bounded number
  of candidates, and a choice between failing and skipping when none matches.
- Candidate checks: the contract's element, text, number and date predicates
  read from each candidate instead of a target, with `not`, `all` and `any`.
- `some` predicate: true when at least one candidate satisfies the check;
  usable by `if` and by `repeat`.
- `repeat` step: check a condition before each iteration, run the body when
  it does not hold, stop when it holds or after `maxIterations`; on exhaustion
  fail or continue. Bounded iterations, body size and total observation time.
- Clear outcomes: a technical error (closed page, unreadable candidates, a
  page that changed while picking) fails the run as today; "nothing matched"
  and "the loop never found it" are a distinct not-found outcome with exit
  code 3 in the CLI and in a hand run.
- Progress: iteration markers, the picked candidate's position, skipped bodies,
  in the progress state, the TUI replay screen, the CLI and the run log.
- Timing: each iteration replays the body's recorded pauses; observation and
  scanning time is never charged to the steps after them.
- A cookbook page, "Book the first appointment on or after a date", with a
  fixture booking site and a headless test that runs it.

Out:

- Editing these steps in the TUI (slice 3, `editor-inputs-and-loops`). Until
  then the editor opens a recording that holds them read-only.
- Nested repeats, repeats that open or close tabs or answer dialogs and file
  choosers, picking with a right click or modifiers, picking "the last" or
  "the nth" match (follow-ups).
- MCP support (`mcp-recording-insight`, after PR #28).

## Risks

- A wrong locator or format looks like "no slot". The run separates them: when
  every scanned candidate was unreadable it is a technical error, not
  not-found, and the message names the formats tried.
- A loop that pages forever: `maxIterations` (at most 100) and the total
  observation budget (iterations times window at most 10 minutes) are checked
  when the recording is loaded.
- The page re-renders between choosing and clicking: the choice is checked
  again just before acting, and a second change is a technical error.

## Success criteria

- The cookbook recording books the first slot on or after `from` on the
  fixture site, paging months as needed, in recorded and human timing.
- With no slot in range it exits 3 and the run log says the loop was exhausted.
- With a broken date format it exits 1 and says no candidate had a readable
  date.
