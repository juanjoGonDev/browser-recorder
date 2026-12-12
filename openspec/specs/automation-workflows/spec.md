# Automation Workflows Specification

## Purpose

Recordings that adapt to the page: conditional steps, how they are stored,
observed, replayed, reported and edited.

## Requirements

### Requirement: Conditional step model

A recording MUST be able to hold an `if` step with a condition, made of a predicate and an observation window in milliseconds from 0 to 60000, and two ordered step lists, `then` and `else`, which may hold any step including another `if`, up to 4 nested levels. Predicates MUST be one of: an element state (exists, visible, hidden, enabled, disabled); element text that contains, equals or matches a regular expression; the page URL that contains, equals or matches; the element count compared with `<`, `<=`, `=`, `>=` or `>`; a number read from the element compared the same way; a date read from the element that is before, on or before, on, on or after, after, or between reference dates; and `not`, `all` and `any` of other predicates, up to 4 levels deep and 8 predicates per group. Element predicates MUST use the recorded target model, frames included, on the `if` step's tab. Text, number and date predicates MUST read the element's text, an input's value or a named attribute. Every compared value MUST be a reference with a `kind`: `literal` for text and numbers, `absolute` (a `yyyy-MM-dd` day) or `relative` (today plus a number of days) for dates.

#### Scenario: Nested condition accepted
- GIVEN a recording whose `if` holds another `if` in its `else` steps
- WHEN it is loaded
- THEN both conditions and all their steps are read

#### Scenario: Too deep
- GIVEN five nested `if` steps
- WHEN the recording is loaded
- THEN loading fails with a message naming the step and the limit

#### Scenario: Invalid predicate
- GIVEN an `if` whose regular expression repeats a repeating group, whose window is 70000, or whose `between` range ends before it starts
- WHEN the recording is loaded
- THEN loading fails with a message naming the field

### Requirement: Condition schema version

A recording whose steps hold an `if` anywhere MUST be written with `schemaVersion` 3; any other recording MUST keep `schemaVersion` 2 and be written byte-identical to what it was. Loading MUST read versions 1, 2 and 3 and MUST NOT write any file. A version this release does not know MUST be refused with a message that names the version and says to update browser-recorder.

#### Scenario: Linear recording unchanged
- GIVEN a version 2 recording without conditions
- WHEN its steps are saved unchanged
- THEN `recording.json` keeps the same bytes apart from `updatedAt`

#### Scenario: Condition makes version 3
- GIVEN a version 2 recording
- WHEN a step is wrapped into an `if` and saved
- THEN `recording.json` has `schemaVersion` 3

#### Scenario: Unknown version
- GIVEN a recording with `schemaVersion` 4
- WHEN it is loaded
- THEN it is refused with a message that names version 4

### Requirement: Bounded observation

A condition MUST be evaluated after the page's DOM content has loaded, repeatedly until it is decided or its window ends, with one evaluation at or after the end; a window of 0 MUST be one immediate check. Every check MUST resolve to holds, fails or pending: before the window ends a check only holds, and one that does not hold yet, or whose value cannot be read yet, stays pending; at the end every check resolves to holds or fails. `not` MUST swap holds and fails and keep pending, `all` MUST stop at the first part that fails and `any` at the first that holds, and a pending part MUST NOT decide a group. A condition MUST be true as soon as it holds and false only when its window ends without it; `not X` MUST be false as soon as X holds and true only when the window ends without X holding. A page read MUST NOT wait past the end of the window, except for a floor of 250 ms on every read, so a read that starts near the end of the window can still be answered; the time left is counted after the presence check. A regular expression MUST run in an isolated context with a 100 ms limit, and running out of time MUST fail the run. A closed page, a single-element target that matches several elements, a present element whose number or date cannot be read at the end of the window, or any page error that lasts to the end of the window MUST fail the run instead of being false. A missing element or attribute MUST read as absent, never as an error. Dates MUST be parsed with the predicate's explicit format list (`iso`, `yyyy-MM-dd`, `dd/MM/yyyy`, `MM/dd/yyyy`, `d MMMM yyyy` with Spanish or English months) and compared by calendar day; an ISO date-time that carries a zone MUST be converted to the replay machine's local day before it is compared, and one without a zone MUST keep its written day; relative dates MUST use the replay machine's local date, or `BROWSER_RECORDER_TODAY` when it is set, and a value of it that is not a real `yyyy-MM-dd` day MUST fail the run. A number MUST be read by one parser: a sign (the Unicode minus too), digit groups joined by a space, a no-break space, a narrow no-break space, a thin space, a dot or a comma, with a tab or a newline ending the number; the condition form MUST read typed numbers with the same rules.

#### Scenario: Optional cookie banner
- GIVEN an `if` that the "Accept" button is visible, with the click on it as its `then` step
- WHEN the page shows the banner
- THEN the click runs
- AND on a page without the banner the click is skipped and the run succeeds

#### Scenario: Closed page
- GIVEN an `if` on a tab that was closed
- WHEN it is evaluated
- THEN the run fails at that step

#### Scenario: Date from a given day
- GIVEN an `if` that a `datetime` attribute is on or after today plus 2 days, with today injected
- WHEN the element shows a date 3 days ahead
- THEN the condition is true

### Requirement: Branch-safe replay

The generated script MUST run only the branch the condition selects and MUST report the other branch's steps as skipped with a `::skip <first> <last>` marker on the steps' pre-order indexes. Dialog and file-chooser expectations of skipped steps MUST never answer a dialog or a file chooser. A tab opened inside a branch MUST only be used inside it, or after the `if` when both branches open it. The time a condition spends observing MUST NOT be charged to the steps after it, and the recorded time of a skipped branch MUST NOT be waited out: a branch MUST start where the steps the other branch recorded before its first step end. The replay command MUST print a taken branch before the skipped one. Every value MUST be rendered as a literal; nothing from the recording is evaluated as code.

#### Scenario: Skipped steps are not done
- GIVEN a replay where a condition is false
- WHEN the run finishes
- THEN the then steps are reported skipped in the progress, the TUI, the CLI and the run log, never done

#### Scenario: Dialog in the untaken branch
- GIVEN a then branch that accepts a dialog and a later step that dismisses one
- WHEN the condition is false
- THEN the later dialog is dismissed

#### Scenario: Long skipped branch
- GIVEN a then branch recorded 20 s long
- WHEN the condition is false
- THEN the next step runs without waiting those 20 s

### Requirement: Conditions in every view

The editor, the replay screen, the CLI and the run log MUST list the steps of every branch in pre-order with the same numbers, and every view, the timeline included, MUST describe an `if` by its condition (check, target, operator, value and window). The timeline MAY list only top-level steps until it lists the tree. Typed values inside branches MUST be redacted from the run log like any other.

#### Scenario: Describe a condition
- GIVEN a recording with an `if` that a button is visible
- WHEN the CLI lists it
- THEN the step's kind is `if` and its target names the check and the button

### Requirement: Editing conditions

The editor MUST show the step tree in pre-order, indented by level, with the first step of a non-empty else branch marked `else`. It MUST offer: `i` wrap the selected step and its follow-ups into an `if`; `e` on an `if` edit its condition in a form adapted to the check; `o` send a step to the other branch; `x` unwrap an `if`; `d` delete, asking first for an `if` that holds steps; `m` move, entering and leaving branches one slot at a time. The form MUST edit one group of up to `MAX_GROUP_SIZE` checks joined by all or any, each with negate, check, target, read source, operator, value and the window, MUST refuse invalid values inline, and MUST refuse with a message a condition nested deeper than one group. Wrap, unwrap, `o` and moves across a branch MUST NOT change any offset. The tab-order guard MUST refuse an edit that uses, after an `if`, a tab opened in only one of its branches, and its tab, opener and URL-wait checks MUST look only at the steps on the same execution path, never at a sibling branch. A move, a wrap or `o` MUST be refused with a message when it would leave a follow-up (dialog, popup, file chooser or URL wait) after a different step than the one that causes it. A `between` range that ends before it starts MUST be refused, relative ends included. Undo MUST cover every operation, and the key hints MUST fit 80 columns.

#### Scenario: Wrap and save
- GIVEN the click on "Accept" selected
- WHEN the user presses `i` and then `s`
- THEN the saved recording holds an `if` that the button is visible with the click in its then steps

#### Scenario: Delete a non-empty if
- GIVEN an `if` with two steps selected
- WHEN the user presses `d` and then `n`
- THEN nothing is deleted

Loading MUST refuse an event whose `pageId` is not `page<number>` and a step that uses a tab only one branch opens. A follow-up (popup, dialog, file chooser, URL wait) MUST be checked per occurrence on its own path (a URL wait on its own tab, a popup on its opener's tab), and the editor MUST refuse a move that would let a different step become its trigger. A condition URL MUST be redacted in the run log before it is shortened. A whole-number threshold MUST be written without an exponent and keep its value on reopen. An ISO date with an impossible calendar date or an invalid clock field MUST be refused before conversion, and years below 100 MUST be kept.

#### Scenario: Tab opened in one branch
- GIVEN a click that opens tab 2 inside a then branch
- WHEN the user moves a step on tab 2 from that branch to after the `if`
- THEN the move is refused with the reason

### Requirement: Input declarations

A recording MUST be able to declare at most 20 inputs, each with a unique `name` matching `^[a-z][A-Za-z0-9_]{0,31}$`, a `type` (`string`, `number`, `boolean` or `date`), an optional `description` of at most 200 characters, and either `isRequired: true` with no `default` or `isRequired: false` with a `default` of its type. A string input MAY declare `minLength`, `maxLength` (at most 2000), `options` (at most 50 strings) and `isSensitive`; a sensitive input MUST be required and MUST NOT declare options. A number input MAY declare finite `min`, `max` and `isInteger`; a supplied number is a JSON number or ASCII text such as `1.234` or `-12.5` (a dot is always the decimal point, `1,5` is refused). Only a string input can be sensitive, so a secret MUST be a string input. A date input's `default`, `min` and `max` MUST be date values of the conditions contract (`absolute` or `relative`). A boolean input declares only its default. A default MUST satisfy its own bounds when they can be checked without a clock, and `min` MUST NOT exceed `max`.

#### Scenario: Valid declarations
- GIVEN a recording declaring a date input `from` with default today plus 1 and min today, and a required sensitive string `pin`
- WHEN it is loaded
- THEN both inputs are read with their bounds

#### Scenario: Required with a default
- GIVEN an input with `isRequired: true` and a `default`
- WHEN the recording is loaded
- THEN loading fails with a message that names `inputs[0].default`

#### Scenario: Sensitive with options
- GIVEN a sensitive string input that declares `options`
- WHEN the recording is loaded
- THEN loading fails with a message that names the input

### Requirement: Input references

A step MUST be able to use an input only through an explicit reference, never through code: a fill `value` MAY be `{ kind: 'input', name, format?, language? }` or `{ kind: 'template', text }`; a goto `url` MAY be `{ kind: 'template', text }`; the text, number and date values of predicates (`TextValue`, `NumberValue`, `DateValue`) MAY be `{ kind: 'input', name }`; and the predicate `{ kind: 'input-is-true', name }` MUST be true exactly when that boolean input is true. A template MUST hold at most 10 placeholders written `{name}` or `{name|format}`, with `{{` and `}}` for literal braces, and at most 2000 characters. Every reference MUST name a declared input of a compatible type: a fill accepts string, number and date inputs; a template accepts string, number and date inputs; a text value accepts string inputs; a number or count value accepts number inputs; a date value accepts date inputs; `input-is-true` accepts boolean inputs. A `format` MUST be one of the conditions contract's date formats and is allowed only on date inputs. A URL template MUST keep its scheme, host and port literal before the first placeholder, MUST render to an http or https URL, and MUST NOT reference a sensitive input. A recording that declares inputs or holds any reference MUST be written with `schemaVersion` 3; a recording without either MUST keep its version and bytes.

#### Scenario: Unknown input
- GIVEN a fill whose value references input `form` while only `from` is declared
- WHEN the recording is loaded or saved
- THEN it is refused with a message that names the step's path and `form`

#### Scenario: Wrong type
- GIVEN a date predicate whose reference is a string input
- WHEN the recording is loaded
- THEN it is refused with a message that names the reference and the expected type

#### Scenario: Placeholder in the host
- GIVEN a goto template `https://{site}/book`
- WHEN the recording is loaded
- THEN it is refused because the origin must be literal

#### Scenario: No input keeps version 2
- GIVEN a version 2 recording without inputs or references
- WHEN its steps are saved unchanged
- THEN `recording.json` keeps the same bytes apart from `updatedAt`

### Requirement: Input resolution

Before a replay starts, supplied values MUST be resolved against the declarations with one rule set: an unknown name, a missing required input, a value of the wrong type and a value out of bounds MUST each be reported with the input's name, and nothing MUST be launched while any is reported. Defaults MUST fill the inputs not supplied. Values MAY be JSON values of the input's type or text: numbers as `-?digits[.digits]`, booleans as `true` or `false`, dates as `yyyy-MM-dd` (a real calendar day), `today`, `+N` or `-N` days with N at most 3660. Relative dates and relative bounds MUST be resolved against one day per run: the replay machine's local date when the run starts, or `BROWSER_RECORDER_TODAY` when it is set. Resolved dates MUST be absolute `yyyy-MM-dd` days.

#### Scenario: Defaults and relative dates
- GIVEN an input `from` with default `+1` and today injected as 2027-01-14
- WHEN a replay starts without `from`
- THEN `from` resolves to 2027-01-15

#### Scenario: Days at the edge of the supported years
- GIVEN a date input `on` with default `+1`
- WHEN today is pinned to 0050-01-01 the default resolves to 0050-01-02, and when it is pinned to 9999-12-31 the replay does not start, because the result cannot be written `yyyy-MM-dd` (the same holds for a supplied `+N` and for a relative bound)

#### Scenario: Numbers beyond the finite range
- GIVEN a number input `price`
- WHEN 400 nines are supplied as text
- THEN the replay does not start and the message says `price` must be a number

#### Scenario: Out of bounds
- GIVEN a number input `people` with max 8
- WHEN 9 is supplied
- THEN the replay does not start and the message names `people` and the bound

#### Scenario: Replay requested without a required input
- GIVEN a recording with a required input `pin`
- WHEN a replay is requested from any surface without a value for it
- THEN no browser starts and the message names `pin`

### Requirement: Inputs in the generated script

The generated script MUST read its inputs from `BROWSER_RECORDER_INPUTS`, a JSON object of at most 16 KiB, apply the same defaults, coercions and bounds as the app, and on any problem print an `::error -` line naming the input and exit with code 2 before opening a browser. The app MUST refuse, before a browser starts, resolved values whose JSON exceeds that limit (Windows caps the whole environment block at 32,767 characters), naming the limit and never a value. The app MUST always set the variable to the resolved values, so a value inherited from the shell never reaches an app run, and MUST pin the run's day by setting `BROWSER_RECORDER_TODAY` to the day it resolved against unless the variable is already set. The script header MUST list each input's name, type and whether it is required, and show the hand-run form. Input values MUST be rendered through data, never as source code.

#### Scenario: Hand run with a value
- GIVEN a script whose recording declares a required date input `from`
- WHEN it runs with `BROWSER_RECORDER_INPUTS='{"from":"2027-01-15"}'`
- THEN the steps use 2027-01-15

#### Scenario: Hand run without a required input
- GIVEN the same script
- WHEN it runs without the variable
- THEN it prints `::error -` naming `from`, opens no browser and exits 2

#### Scenario: Shell value ignored by the app
- GIVEN `BROWSER_RECORDER_INPUTS` set in the user's shell
- WHEN the CLI replays the recording
- THEN the child receives only the values the CLI resolved

### Requirement: Date-formatted fill

A fill whose value is a date input MUST type the date in its `format` (`yyyy-MM-dd` when omitted), with month names in its `language` (`en` when omitted, or `es`) for `d MMMM yyyy`. When the target is a native `date`, `month`, `week` or `datetime-local` input, the fill MUST set the native value for that type instead of typing, in recorded and human timing alike; a native `time` input or any other native input that cannot hold a day MUST fail the step. A template MUST render numbers as plain decimals and dates in their placeholder's format, and a URL template MUST percent-encode every rendered value and MUST keep the template's origin at run time.

#### Scenario: Text date field
- GIVEN a fill bound to `from` with format `dd/MM/yyyy` on a text input
- WHEN `from` is 2027-01-05
- THEN the field holds `05/01/2027`

#### Scenario: Text date field keeps the recorded timing
- GIVEN a fill bound to a date input at 100 ms on a text field, followed by a click at 200 ms, in recorded mode
- WHEN replayed
- THEN the typing is planned to end at the fill's offset with the deadline and instant fallback of any fill, while a native date field is still filled at once, without typing

#### Scenario: Native date field
- GIVEN the same fill on an `input type=date`
- WHEN it runs in human timing
- THEN the field's value is `2027-01-05`

#### Scenario: Encoded URL value
- GIVEN a goto template `https://clinic.example/slots?service={service}`
- WHEN `service` is `cut & dry`
- THEN the page visited is `https://clinic.example/slots?service=cut%20%26%20dry`

### Requirement: Inputs stay private in logs and views

The run log MUST record the inputs a run used by name, with number, boolean and date values shown and string values masked, and every supplied string value of at least 3 characters MUST be redacted from every text the run log keeps. The timeline, the editor rows and the CLI step list MUST show a bound value by its source, such as `{from|dd/MM/yyyy}`, and never a resolved string value. A sensitive input's value MUST never be printed, logged or shown.

#### Scenario: Masked string in the run log
- GIVEN a run with a string input `service` set to `Dr Ruiz`
- WHEN its run log is written
- THEN the log lists `service` as masked and no text in it contains `Dr Ruiz`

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

A `repeat` step MUST hold an `until` condition (the contract's condition: predicate and window), `maxIterations` from 1 to 100 (12 when omitted), `ifExhausted` `fail` or `continue` (`fail` when omitted) and a `body` of 1 to 50 steps counted in run order. It MUST evaluate `until` before every iteration and once more after the last; when it holds the loop MUST end; otherwise it MUST run the body, at most `maxIterations` times. When the loop ends because `until` held before the first iteration, the body MUST be reported skipped. When `until` never held, `fail` MUST end the run with the not-found outcome and `continue` MUST warn and go on. `maxIterations` plus one (the check after the last iteration) times the `until` window MUST NOT exceed 600000 ms. A repeat MUST NOT hold another repeat; its body MUST NOT hold `page-opened`, `page-closed`, `dialog` or `set-input-files` steps; an `if` and a `pick-first` inside a body are allowed, and nesting of `if` and `repeat` together MUST stay within the contract's depth of 4. A recording holding a `repeat` or a `pick-first` MUST be written with `schemaVersion` 3.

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
- GIVEN `maxIterations` 60 and an `until` window of 10000 ms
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
