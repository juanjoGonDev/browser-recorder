# Design: recording conditions

## Model (contract)

`src/shared/domain/condition.ts` holds the predicate types and limits;
`recording-event.ts` adds one union member:

```ts
Base<'if'> & {
  condition: { predicate: Predicate; windowMs: number };
  then: RecordingEvent[];
  else: RecordingEvent[];
}
```

Predicates are a discriminated union on `kind`: `element` (state exists,
visible, hidden, enabled, disabled), `text` (contains, equals, matches),
`url` (contains, equals, matches), `count` and `number` (`<`, `<=`, `=`,
`>=`, `>`), `date` (range before, on-or-before, on, on-or-after, after, or
between), and `not`, `all`, `any`. Element predicates carry a `Target`, so
frames work as for any step; the tab is the `if` step's `pageId`. Text, number
and date predicates read through a `source`: `{ kind: 'text' }`,
`{ kind: 'value' }` or `{ kind: 'attribute', name }`.

Every compared value is a discriminated reference, never a bare scalar:
`{ kind: 'literal', text }`, `{ kind: 'literal', number }`, and for dates
`{ kind: 'absolute', date: 'yyyy-MM-dd' }` or `{ kind: 'relative', days }`
(today plus days, in the replay machine's local time zone). A later change adds
`{ kind: 'input', name }` without breaking stored files.

Limits (named in `condition.ts`): `MAX_BRANCH_DEPTH` 4 nested ifs,
`MAX_PREDICATE_DEPTH` 4, `MAX_GROUP_SIZE` 8 predicates per group,
`DEFAULT_WINDOW_MS` 5000, `MAX_WINDOW_MS` 60000, `MAX_VALUE_LENGTH` 500,
`MAX_PATTERN_LENGTH` 200, `MAX_RELATIVE_DAYS` 3660 and attribute names of at
most 64 characters from the HTML name characters.

## Identity

A step's identity is its pre-order index in the tree (an `if`, then its `then`
steps, then its `else` steps). The script, the progress state, the CLI and
the run log all number steps from the same saved revision, so the identity is
exact within a run, and a linear recording keeps the indexes it had. Persisted
IDs that survive edits are a follow-up for the workflow model.

## Persistence

`parseRecording` reads versions 1, 2 and 3, validates every step of the tree
(base fields everywhere, the full `if` shape and its predicates), and returns
`schemaVersion: 3` when the tree holds an `if`, else `2`. Nothing else changes
in the output, so a recording without a condition saves byte-identical.
Loading never writes. An older release refuses version 3 with "Unsupported
schemaVersion 3; this version reads 1 and 2."; this release words the same
error as "… reads 1 to 3. Update browser-recorder to open it."

Regular expressions are validated when read: at most `MAX_PATTERN_LENGTH`
characters, compiled with the `u` flag, and a repeated group that repeats
something or chooses between alternatives (`(a+)+`, `(a|a)+`, `(.*a){12}`) is
refused. That shape check is only a first filter; the replay runs every
pattern again under a hard limit (see Observation). Absolute dates must be
real calendar days, and `between` must not end before it starts when both ends
are absolute or both are relative (`+3..today`); an absolute end against a
relative one cannot be compared before the day of the replay. An impossible calendar date or an invalid clock field in an ISO date is refused before conversion, and years below 100 are kept. A stored whole-number threshold is written back without an exponent, so reopening the form keeps its value.

## Observation

`rt.decide({ page, windowMs, then, else }, evaluate)` waits for the page's
`domcontentloaded`, then evaluates the predicate every 100 ms until it is
decided or the window ends; the last evaluation runs at or after the deadline,
so a window of 0 is one immediate check.

Every check resolves to one of three states: it holds, it fails or it is
pending. Before the window ends a check only ever holds: a check that does not
hold yet, or whose value cannot be read yet, stays pending, and at the last
evaluation every check resolves to holds or fails. The probe combines the
states: `not` swaps holds and fails and keeps pending, `all` stops at the first
part that fails and `any` at the first that holds, and a pending part never
decides a group. So `X` is true as soon as it holds and false when the window
ends without it, and `not X` is false as soon as X holds and true only when the
window ends without X ever holding (it is never true the moment X is merely
absent). `input-is-true` renders as `rt.input("x") === true` and needs no
probe method. Technical errors fail the run and are never false:

- the page is closed, before the first look or while the window runs;
- a single-element target matches more than one element (ambiguous);
- at the last evaluation, a present element whose number or date cannot be
  parsed, or an `inputValue` on an element that is not a field.

Errors from the page that come and go (a navigation tearing down the frame)
keep the check pending inside the window and are thrown only at the last
evaluation. A page read (`isEnabled`, `inputValue`, `innerText`,
`getAttribute`) never waits past the end of the window: its timeout is the
smaller of 1 s and the time left, but never below 250 ms
(`MIN_READ_TIMEOUT_MS`), counted after the presence check: every read has that floor, so a read that starts near
the end of the window, the last look included, can still be answered; 1 ms
made the integration run fail on a plain `innerText`.

A `matches` pattern runs in a context of its own (`node:vm`) with a limit of
100 ms, because the shape check cannot rule out every pattern that backtracks
without end; running out of time fails the run with an error naming the
pattern. Element
text is `innerText`, an input's value is `inputValue`, an attribute is
`getAttribute`; each read is truncated to 2000 characters. Text `contains` and
`equals` compare whitespace-collapsed, trimmed text; `isCaseSensitive: false` lowercases
both sides. A missing attribute reads as absent.

Numbers: the first numeric token of the text; a sign (the Unicode minus
`\u2212` too) may lead it, and a space, a no-break space, a narrow no-break
space or a thin space inside it are dropped (a tab or a newline ends the
number); with both `.` and `,` the last one is the decimal mark; one kind
repeated is grouping; a single separator followed by exactly three digits
after a non-zero integer part is grouping (`1.234` and `1,234` are 1234),
otherwise decimal (`1,5`, `12.50`). A value too large to be finite is
unreadable. One parser, `parseLocaleNumber` in `shared/domain/condition.ts`,
is the specification; the condition form reads its number through
`parseWholeNumber` (the same rules on a text that must be one number), and
the script carries the same rules in `condition-prelude.ts`. A test holds
both to one table of inputs.

Dates: the format list is explicit and tried in order; the first format that
finds a date anywhere in the text wins. Formats: `iso` (the date part of an
ISO 8601 date or date-time, as `datetime` attributes hold; a date-time with a
zone, such as `2026-12-09T23:30:00-05:00` or `...Z`, names an instant, so its
day is the local day of the replay machine at that instant, while a date or a
date-time without a zone keeps the day it is written with), `yyyy-MM-dd`,
`dd/MM/yyyy`, `MM/dd/yyyy`, `d MMMM yyyy` (Spanish or English month names,
optional "de"). Comparison is by calendar day, with no times. Today is the
replay machine's local date, or `BROWSER_RECORDER_TODAY` (`yyyy-MM-dd`) when
set, which is how tests inject the clock. A pinned value that is not a real
`yyyy-MM-dd` day fails the run.

## Generated script

```js
await rt.at(1000, { isFollowUp: true, isPassive: true }); rt.mark(3);
if (await rt.decide({ page: page1, windowMs: 5000, then: [4, 4], else: [5, 4] },
    async (probe) => await probe.state(page1.getByRole(...), "visible"))) {
  ...then steps, indented
} else {
  ...else steps
}
rt.reach(2000);
```

The predicate renders to probe calls joined by `&&`, `||` and `!`; every value
goes through `jsString`, `jsNumber` or `renderTarget`, never `eval`. An `if`
is a follow-up for pacing (no human delay) and arms no navigation wait.

Branches: `decide` prints `::skip <first> <last>` for the untaken branch (the
CLI prints a taken branch before the skipped one, as steps print in run order)
and
remembers the range. Dialog and file-chooser queues keep their per-page FIFO
in pre-order, and every answer first drops entries of skipped steps, so only
the expectations of the path that runs are ever answered. A tab opened inside
a branch is declared `let pageN;` at the top and assigned in the branch; the
editor refuses a step that uses a tab opened in only one branch after the
`if`. The tab, opener, `wait-for-url` and dialog checks look only at the steps
on the same execution path: a branch never sees its sibling branch, and a step
after the `if` sees both. Loading applies the same rules: a `pageId` that is not `page<number>` (it becomes a variable name in the script) and a step on a tab only one branch opens are refused. A follow-up is checked per occurrence and along its own path: a URL wait follows its own tab and a popup its opener's tab. The editor also refuses a move (`m`), a wrap or a
send to the other branch (`o`) that would leave a follow-up (dialog, popup,
file chooser, URL wait) after a different step than the one that causes it.

Neighbours: a fill's focus and a drag's next offset are read among the step's
siblings, so a branch never looks into the other branch.

## Timing

Recorded mode keeps absolute offsets on a schedule clock:

1. The time a condition spends observing is not charged: the clock pauses
   while `decide` runs.
2. Steps inside the taken branch keep their recorded offsets on that clock. A
   branch starts where the steps the other branch recorded before its first
   step end (`rt.reach` at the top of the branch), so it keeps its own pauses
   and never waits out the branch that did not run.
3. After the block, `rt.reach(blockEnd)` moves the clock forward to the
   block's last recorded offset (the `if` and both branches), never backward.
   The next step waits only its own pause after the block, and the untaken
   branch's recorded time is never waited out; a run that is late stays late,
   as a linear run does.

Human mode is unchanged: its pauses never read offsets. Marker elapsed times
are schedule times in recorded mode.

## Progress

`::skip <first> <last>` is a new marker; `::step`, `::done`, `::error` and the
rest are unchanged, so an older parent ignores it as an unknown line. The
progress state gains a `skipped` status: a skip range marks pending steps
skipped, and reaching a later step or finishing never turns a skipped step into
done. The TUI replay screen shows skipped rows muted with "skipped"; the CLI
prints `skipped` instead of a time; the run log records `skipped`.
`stepOffsetsMs`, the CLI step list and the run log
read the flattened tree, so every index lines up with the script's markers.
Redaction collects typed values from the whole tree, and a URL condition is redacted before the run log shortens it.

## Editor

Rows are the flattened tree, indented two cells per level in the summary
column; the first step of a non-empty else branch reads `else <summary>`
instead of a separate `else` row, so every row is a step and the cursor, the
counts and the step numbers stay the pre-order identity. Empty branches show
nothing.

| Key | In browse mode |
| --- | --- |
| `i` | wrap the selected step and the follow-ups after it (dialog, upload, URL wait) into an `if` whose condition is visible(its own target), else visible(the first target of a step on its tab), else URL contains `/`, with `DEFAULT_WINDOW_MS` |
| `e` | on an `if`, open the condition form |
| `o` | send the selected step to the near end of the other branch of its `if` (the top of else, the bottom of then) |
| `x` | unwrap the selected `if`: its then steps, then its else steps, take its place |
| `d` | delete; an `if` with steps asks `Delete step N and the M steps inside it? [y/N]` |
| `m` | move; moving crosses into and out of branches one slot at a time |

The browse hints add `i if` always, `x unwrap` on an `if` and `o other` inside
a branch; when both show, `↑↓ select` gives way so the bar fits 80 columns.

Move slots: down from the last then step enters the top of the else branch,
down from the last else step leaves the block below it; up mirrors it. A step
next to an `if` enters it at the near end: down enters the top of the then
branch, up enters the bottom of the else branch, or of the then branch when
else is empty. An `if` moves with its branches as one block. Moving or
wrapping never nests deeper than `MAX_BRANCH_DEPTH`; past either end of the
draft a move does nothing.

Timing of edits: operations inside one list keep the editor's rules, an `if`
counting as one step whose block shifts as a unit. Wrap, unwrap, `o` and moves
across a branch boundary never change an offset. The pause before a step is
measured from the previous step that runs before it: the `if` for the first
step of a branch, the block end for the step after an `if`; the detail line
says "after step N" or "after the branches of step N". Editing a pause shifts
the later steps of its list and the steps after the enclosing blocks, and the
recording's duration grows with the last step.

Condition form (`condition-form.ts` holds the model and readers,
`editor-input.ts` the builders and their messages): one group of up to
`MAX_GROUP_SIZE` checks joined by all/any, each check negatable, with fields
adapted to its kind: target (cycled among the condition's own targets, then
the targets of the steps on the `if`'s tab), state, read source and attribute,
operator, value, case (any or exact), date formats (`dd/MM/yyyy`,
`MM/dd/yyyy`, `d MMMM yyyy`, `yyyy-MM-dd`, `iso`), and the window in seconds.
Date values are `yyyy-MM-dd`, `today`, `+N` or `-N`, and `a..b` for between.
Up/Down and Tab change field, Left/Right cycle a choice or move the caret of a
typed field (window, attribute, value), Ctrl+N adds a check, Ctrl+R removes
the focused one, Enter applies, Esc cancels. Invalid input keeps the form open
with the reason; an unchanged condition closes without an undo step. A
condition nested deeper than one group (or a doubly negated check) is refused
with a message instead of opening read-only: it is edited in the file. Undo
covers every operation.

The tab-order guard runs on the tree: a tab is open after an `if` only when it
was open before it or opened in both branches (a step that uses a tab only one
branch opens is a `one-branch` problem), and closed after it when either
branch closes it. The navigation column reads the flattened tree.

## File budget

The branch moved to `feat/recording-step-editor`, stacked on
`feat/recording-restart-pause` with the MCP pull requests after it, with at
most 95 changed paths against it (56 before this change). To stay inside it:
the condition parser is its own module and the tree walk lives in
`parse-recording.ts`; the pattern, attribute and calendar checks sit in the
shared `condition.ts` so the editor form validates with the same rules;
`flattenSteps`, `containsCondition` and `blockEndMs` live with the step model
in `recording-event.ts`; the step-tree rows live in `editor-rows.ts` and the
condition form renders inside `editor-screen.ts`. The security notes are in
the README "Conditions" section rather than `SECURITY.md`, and the timeline
keeps listing top-level steps (see follow-ups), both for the same budget.

## Deviations

- Editor rows mark the first else step inline instead of an `else` row (the
  delta spec is reworded to match).
- The form takes up to `MAX_GROUP_SIZE` (8) checks, the contract's limit,
  instead of four.
- A nested condition is refused with a message rather than opened read-only.
- The generator does not check tab lifetimes across branches itself: the
  editor's tab-order guard refuses such drafts, and a hand-edited file that
  uses a tab only one branch opened fails at that step with a technical
  error.

## Follow-ups

- MCP `describe_recording` for conditions, in the MCP pull request.
- A backup of the version 2 file before the first version 3 write (PR #23
  design, "provide backups before v3 writes"): it needs a repository port
  operation.
- Variable equality and input references (`{ kind: 'input' }`).
- Wrapping a range of steps in one key.
- Editing nested groups deeper than one level in the form.
- Persisted step IDs that survive edits.
- Recording an alternate branch from a replayed prefix (tasks 3.4).
- The timeline screen lists only top-level steps; it should list the
  flattened tree like the editor and the replay screen.
- Certificate origin hints ignore `goto` steps inside branches.
- The library summary counts top-level steps.
- A `wait-for-url` armed by a step in a skipped branch: the editor keeps them
  together on wrap, but a hand-edited file can separate them.
- Readiness-based waits for edited workflows instead of recorded offsets.

## Stack integration follow-up

Condition comparison operators are serialized strings in generated code, like
other recording values. The shared `jsString` serializer emits `\u003C` and
`\u003E`; JavaScript parses those escapes back to the original operators for
`probe.compare`. The regression test must assert the escaped source and valid
module syntax. For numeric condition values, render `Number(<safe string
literal>)` rather than interpolating the serialized digits as source. This
keeps finite numbers as data while preserving their value at runtime. The
shared `jsNumber` serialization remains unchanged.
