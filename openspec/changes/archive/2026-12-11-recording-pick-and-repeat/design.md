# Design: pick-first-matching and bounded repeat

## Context

The conditions contract (`9e8c6cf`, PR #29) gives predicates with targets and
sources, `Condition { predicate, windowMs }`, bounded observation through
`rt.decide` and a probe, `::skip <first> <last>`, the `skipped` status,
pre-order identity through `flattenSteps`, and a schedule clock that pauses
while a condition observes and moves to the block end with `rt.reach`.
`recording-inputs` adds input references and `FillValue`. This change adds
three members and reuses all of that.

## Schema

`src/shared/domain/condition.ts` gains the candidate check and `some`:

```ts
type Targeted = Extract<Predicate, { kind: 'element' | 'text' | 'number' | 'date' }>;
/** A predicate read from one candidate: the contract's shapes without a target. */
export type CandidateCheck =
  | DistributiveOmit<Targeted, 'target'>
  | { readonly kind: 'not'; readonly predicate: CandidateCheck }
  | { readonly kind: 'all' | 'any'; readonly predicates: readonly CandidateCheck[] };
// Predicate gains:
//   | { kind: 'some'; target: Target; where: CandidateCheck; maxCandidates: number }
```

`src/shared/domain/recording-event.ts` gains two members:

```ts
| (Base<'pick-first'> & {
    readonly target: Target;           // every candidate; nth is null
    readonly where: CandidateCheck;
    readonly action: { readonly kind: 'click' } | { readonly kind: 'fill'; readonly value: FillValue };
    readonly windowMs: number;
    readonly maxCandidates: number;
    readonly ifNone: 'fail' | 'skip';
  })
| (Base<'repeat'> & {
    readonly until: Condition;
    readonly maxIterations: number;
    readonly ifExhausted: 'fail' | 'continue';
    readonly body: readonly RecordingEvent[];
  })
```

The cookbook recording, abridged:

```json
{
  "schemaVersion": 3,
  "name": "Book dentist",
  "inputs": [
    { "name": "from", "type": "date", "isRequired": false, "default": { "kind": "relative", "days": 1 } }
  ],
  "events": [
    { "kind": "goto", "offsetMs": 0, "pageId": "page1", "url": "https://clinic.example/booking" },
    { "kind": "repeat", "offsetMs": 1800, "pageId": "page1",
      "until": { "windowMs": 3000, "predicate": {
        "kind": "some",
        "target": { "locator": { "kind": "css", "selector": "button.slot" }, "nth": null, "framePath": [], "description": "slot buttons" },
        "maxCandidates": 100,
        "where": { "kind": "all", "predicates": [
          { "kind": "element", "state": "enabled" },
          { "kind": "date", "source": { "kind": "attribute", "name": "data-date" }, "formats": ["iso"],
            "range": { "kind": "on-or-after", "date": { "kind": "input", "name": "from" } } } ] } } },
      "maxIterations": 12, "ifExhausted": "fail",
      "body": [
        { "kind": "click", "offsetMs": 2300, "pageId": "page1", "button": "left", "modifiers": [],
          "target": { "locator": { "kind": "role", "role": "button", "name": "Next month" }, "nth": null, "framePath": [], "description": "Next month" } }
      ] },
    { "kind": "pick-first", "offsetMs": 4100, "pageId": "page1",
      "target": { "locator": { "kind": "css", "selector": "button.slot" }, "nth": null, "framePath": [], "description": "slot buttons" },
      "where": { "...": "same check as the repeat" },
      "action": { "kind": "click" }, "windowMs": 5000, "maxCandidates": 100, "ifNone": "fail" },
    { "kind": "click", "offsetMs": 6000, "pageId": "page1", "...": "Confirm" }
  ]
}
```

Named limits: `MAX_CANDIDATES` 500, `DEFAULT_MAX_CANDIDATES` 100,
`MAX_ITERATIONS` 100, `DEFAULT_MAX_ITERATIONS` 12,
`MAX_REPEAT_OBSERVATION_MS` 600000, `MAX_REPEAT_BODY_STEPS` 50,
`MAX_REPEAT_DEPTH` 1, plus the contract's window and depth limits.

## Decisions

### D1. One scan for `some` and `pick-first`

`probe.scan(locator, where, maxCandidates, mode)` counts the matches, walks
`locator.nth(i)` in document order up to the cap, and evaluates `where` with the
contract's readers (`innerText`, `inputValue`, `getAttribute`, truncated to 2000
characters, the same number and date parsers). It stops at the first match and
returns `{ position, scanned, total, unreadable }`. `some` is that scan inside
`rt.decide`; `pick-first` runs it in its own window with the same 100 ms polling
and the same "last evaluation at or after the deadline" rule. Rationale: one
reading of "matches" for the condition that waits for a slot and the step that
clicks it, so the loop never stops on a slot the pick then rejects.

### D2. Not found versus broken

At the end of a window without a match: zero candidates, or at least one
readable candidate, is "no match" (false for `some`, not-found for
`pick-first`); every scanned candidate unreadable is a technical error naming
the formats, because a site that shows dates nobody can read means the
recording is wrong, not that the calendar is empty. A closed page and errors
that last to the deadline fail as in the contract. Exit code 3 for not-found
(`::none <step> none-found|exhausted`) lets a cron job or, later, an AI client
tell "no appointment" from "the recording broke" without parsing text.

### D3. Re-check before acting

Between the scan and the click, a calendar may re-render. The chosen
`locator.nth(position)` is evaluated again right before the input plan runs; a
mismatch triggers one immediate rescan; a second mismatch fails with "The
candidates changed while step N was picking." Bounded: at most two scans per
pick after the window.

### D4. Acting reuses the recorded input path

The click or fill runs through the existing input plan on the chosen locator, so
human timing moves the pointer and types as for any recorded step, and the
picked click arms navigation (`armsNavigation` learns `pick-first`) and can be
the opener of a following `page-opened`. Order in the script: `rt.at`,
`rt.mark(n)`, scan (clock paused), plan, perform. The marker comes before the
scan so the step shows running while it looks.

### D5. Repeat checks first

`until` is checked before every iteration (a page that already shows a slot
clicks nothing) and once after the last. At most `maxIterations` body runs and
`maxIterations + 1` checks. Rendering:

```js
await rt.at(1800, { isFollowUp: true, isPassive: true }); rt.mark(1);
await rt.repeat({ page: page1, step: 1, body: [2, 2], startMs: 1800,
    maxIterations: 12, windowMs: 3000, ifExhausted: 'fail' },
  async (probe) => await probe.some(page1.locator("button.slot"), where1, 100),
  async () => {
    await rt.at(2300, { page: page1 }); rt.mark(2);
    // the recorded click on "Next month"
  });
rt.reach(2300);
```

`where1` is a rendered check function built like the contract's predicates:
every value through `jsString`, `jsNumber`, `renderTarget` or `rt.input`.

### D6. Iteration timing

The contract's schedule clock never moves backward, except here: at the start
of each iteration `rt.repeat` sets schedule time back to the repeat's own
offset, so the body's `rt.at` calls wait their recorded pauses again instead of
running at once with past offsets. Checking `until` pauses the clock, as
`decide` does. After the loop, `rt.reach(blockEnd)` as after an `if`. In human
timing nothing reads offsets. Marker elapsed times stay schedule times, so
drift inside a body compares each iteration with the recording.

### D7. Progress protocol

| Marker | Meaning | Progress effect |
| --- | --- | --- |
| `::iter <step> <n> <first> <last>` | iteration n starts | body steps → pending; repeat `iteration = n` |
| `::pick <step> <position> <scanned>` | a candidate was chosen | pick-first `pick = { position, scanned }` |
| `::skip <first> <last>` (contract) | zero iterations, or a skipped pick | steps → skipped |
| `::none <step> <reason>` | not-found outcome | `notFound = { step, reason }`; status failed on exit |

Older parents ignore the new lines as logs. `StepProgress` gains `iteration`
and `pick`, `ReplayProgress` gains `notFound`. A step reached again in a later
iteration goes from pending to running to done as usual; reaching a step after
the body marks earlier pending steps done only if they ran in the last
iteration (the reset makes that exact). Cancellation leaves pending steps
pending.

### D8. Validation lives with the parser

`parse-workflow-steps.ts` (new, next to `parse-condition.ts`) reads
`pick-first`, `repeat`, candidate checks and `some`, with the contract's
`fail(field, expected)` paths. `parse-recording.ts` dispatches the two kinds
like `if` and counts `repeat` and `if` nesting together. `needsVersion3`
(from `recording-inputs`) learns both kinds. `flattenSteps` puts a repeat's
body after it; `pick-first` is a leaf.

### D9. Editor guard until slice 3

The editor's tree operations know `if` only. Until `editor-inputs-and-loops`,
opening a recording that holds a `repeat` or a `pick-first` shows its rows
read-only with the notice `Repeat and pick-first steps can be viewed but not
edited yet.` and refuses every change. Rows render through `describe-step`.

### D10. Run log and views

Run-log steps gain `iteration` and `pick`; the log gains
`notFound: { step, reason } | null`. The CLI's step line and failure line and
the TUI replay rows use the same wording. Exit code mapping lives in
`exit-code.ts` (`not-found` outcome → 3).

## Security

- Every rendered locator and value goes through the contract's renderers; a
  check is data compiled to probe calls, never evaluated text.
- Candidate text is read, truncated and compared inside the child; nothing a
  page shows reaches the parent except the position number.
- Bounds (`maxCandidates`, `maxIterations`, windows and the 10-minute repeat
  budget) are checked at load, so a hand-edited or AI-written file cannot loop
  without end.

## File forecast

About 59 changed paths against `feat/recording-inputs`: 26 source, 24 tests
and fixtures, 9 docs after archiving (README and the cookbook included). The
list is in tasks.md.

## PR #23 tasks advanced (none completed in full)

- "- [ ] Specify partial re-recording, breakpoints, switch, bounded loops,
  retry and reusable subflows." (bounded loops specified and built)
- "- [ ] Add explicit stable-ID progress markers and skipped states; add
  readiness timing for edited workflows." (iteration and pick markers, skipped
  bodies)
- "- [ ] Add headless fixture tests for stock true, stock false, unknown,
  missing data, bad input, cancellation and malformed output." (found, not
  found, unreadable, cancellation in a loop)

## Follow-ups

- Nested repeats; repeats over tabs, dialogs and file choosers.
- Pick the last or the nth match; sort candidates by their date.
- Right click and modifiers on a picked click.
- Readiness waits (network idle, element stable) as an alternative to the
  recorded pauses inside a loop.
- Extract the picked value into a variable or output (PR #23 outputs).
