# Delta for automation-workflows: typed inputs

## ADDED Requirements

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
