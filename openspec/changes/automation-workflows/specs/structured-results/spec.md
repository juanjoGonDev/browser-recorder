# Structured results

## ADDED Requirements

### Requirement: Result steps
A recording MAY hold `assert` and `extract` steps anywhere in its step tree. Each MUST have a unique name, MUST NOT change the page and MUST be validated strictly by the loader. A recording with at least one result step MUST be schema version 4; one without MUST keep its version and its bytes.

#### Scenario: Declare results
- GIVEN a v3 recording and an added `extract` step named `price`
- WHEN it is saved
- THEN it is written as version 4 with the step in place
- AND a recording without result steps is byte-identical to before

#### Scenario: Duplicate or invalid
- GIVEN two result steps named `price`, or an invalid transform pattern
- WHEN the recording is validated
- THEN validation fails with the step position and nothing is written

### Requirement: Assertions
An `assert` step MUST evaluate an existing `Condition` within its window and report `passed` or `false`. `false` MUST mean the page was healthy and the state was absent after the whole window. A page or navigation error MUST be `error`, never `false`.

#### Scenario: Element appears
- GIVEN an assert that an add-to-cart button is visible within 5000 ms
- WHEN the button appears after 2 s
- THEN the result is `passed`

#### Scenario: Business false
- GIVEN the same assert and a sold-out page without the button
- WHEN the window ends
- THEN the result is `false` and the run status is `succeeded`

#### Scenario: Closed page
- GIVEN the page closes while the assert is waiting
- WHEN it is evaluated
- THEN the result is `error` with code `page-closed` and the run fails

### Requirement: Extractions
An `extract` step MUST read a text, value, attribute, count or existence from a target, apply its ordered transforms and return a value of its declared type, or a list when `multiple` is set. An absent required element after the window MUST be `not-found` (a failed run, exit 1); an absent optional one MUST be `missing` with a null value; text that does not parse MUST be `error` with code `parse-failed`.

#### Scenario: Price with locale
- GIVEN an extract with a `money` transform (decimal `,`, group `.`) on the text `1.234,56 €`
- WHEN it runs
- THEN the value is `{ "amount": 1234.56, "currency": "EUR" }`

#### Scenario: Ambiguous currency
- GIVEN the text `$1,299.00` and no declared currency
- WHEN it runs
- THEN the result is `error` with code `ambiguous-currency`
- AND with a declared currency `USD` the value is `{ "amount": 1299, "currency": "USD" }`

#### Scenario: List
- GIVEN an extract with `multiple.maxItems` 20 over a list of sizes
- WHEN it runs
- THEN the value is the array of trimmed texts in page order
- AND one unparseable item fails the whole result

#### Scenario: Ambiguous locator
- GIVEN an extract with `multiple: null` whose target matches 3 elements
- WHEN it runs
- THEN the result is `error` with code `ambiguous-locator`

#### Scenario: Boolean and date
- GIVEN texts `Yes` with a `boolean` transform and `19/12/2026` with a `date` format `DD/MM/YYYY`
- WHEN they run
- THEN the values are `true` and `2026-12-19`

#### Scenario: Assert on an extracted value
- GIVEN an extract `price` and an assert with a `number` condition `lt 1500` over `{ result: price }`
- WHEN the price is 1299
- THEN the assertion is `passed`

#### Scenario: Repeat
- GIVEN an extract inside a repeat that ran 3 times
- WHEN the run ends
- THEN the result holds the last iteration value

#### Scenario: Unreadable text
- GIVEN the element text `N/A` and a `number` transform
- WHEN it runs
- THEN the result is `error` with code `parse-failed`, not `missing`

### Requirement: Branch-aware evaluation
Results MUST be evaluated at their step position on that step's page. A result in a branch not taken MUST be `skipped` with a null value.

#### Scenario: Untaken branch
- GIVEN an extract inside the `else` branch of an `if`
- WHEN the `then` branch runs
- THEN the extract is `skipped`

### Requirement: Result envelope
The system MUST build one versioned envelope (`resultsVersion` 1) with run ID, slug, status, duration, ordered `results`, a flat `output` map and a sanitised `error`, built in the shared kernel from the persisted run log, for the CLI, MCP and HTTP alike. Output MUST be null-valued for skipped, missing and errored results.

#### Scenario: Same data everywhere
- GIVEN a run that extracted a price
- WHEN read through `--json`, `replay_recording` and the HTTP route
- THEN the three carry the same `results` and `output`

### Requirement: Results stay private
Every returned string MUST pass the run log redactor with the run's typed values, and URL-like strings MUST lose their query and fragment. A password field, and the value (or `value` attribute) of a field filled as sensitive, MUST NOT be extractable; any other echo of a sensitive input MUST be masked. Results MUST NOT include page HTML or raw stderr.

#### Scenario: Typed value on the page
- GIVEN an input `pin` with value `4821` and a page that echoes it
- WHEN an extract reads that text
- THEN the returned value shows the masked placeholder, not `4821`

#### Scenario: URL query
- GIVEN an extract of a link href `https://shop.test/p?token=abc`
- WHEN it is returned
- THEN the value is `https://shop.test/p`

#### Scenario: Coincidental number
- GIVEN a typed secret `4821` and an extract that parses the number 4821
- WHEN it is returned
- THEN the number is not masked, while a string containing `4821` is masked

#### Scenario: Error message
- GIVEN a failure message that contains a typed secret
- WHEN the envelope is built
- THEN `error.message` shows the masked placeholder

#### Scenario: Password field
- GIVEN an extract over a password input
- WHEN it runs
- THEN the result is `error` with code `sensitive-source`

### Requirement: Bounded results
A string result MUST NOT exceed 2000 characters, a list 100 items and the whole result set 16 KiB. Excess MUST be `error` with code `limit-exceeded`.

#### Scenario: Oversized list
- GIVEN an extract with `maxItems` 100 over 150 matching elements
- WHEN it runs
- THEN the value holds the first 100 only if `maxItems` says so, and a larger request is rejected by validation
