# Delta for recording-capture: dialog ordinal and text

## ADDED Requirements

### Requirement: Dialog ordinal and text

A `dialog` event MUST store the `ordinal` of the dialog on its page (1 for the first dialog the page opened in the session, counted when the dialog opens, whether or not its answer is recorded), its `dialogType`, `message` and the prompt `defaultValue`. A dialog answered while paused, or opened by an unrecorded paused action, MUST still use up its ordinal, so a later recorded dialog keeps its own number. A restart MUST start counting again. A recording read without `ordinal` MUST get one from the order of the page's dialog steps, and without `defaultValue` the empty text, without the file being rewritten. An `action` of `null` means no answer; a recording that holds one MUST be written with `schemaVersion` 3 and an `ordinal` that is not a whole number from 1 MUST be refused.

#### Scenario: A paused dialog leaves a gap
- GIVEN a page that opens a confirm while paused and another confirm after the resume
- WHEN the second one is answered
- THEN its event has ordinal 2 and no event has ordinal 1

#### Scenario: Old recording
- GIVEN a recording whose dialog steps have no ordinal
- WHEN it loads
- THEN the page's dialog steps get 1, 2, ... in order

#### Scenario: Bad ordinal
- GIVEN a dialog step with ordinal 0
- WHEN the recording loads
- THEN it is refused naming the field
