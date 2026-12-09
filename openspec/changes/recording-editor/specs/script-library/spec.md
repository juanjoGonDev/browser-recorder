# Delta for script-library

## ADDED Requirements

### Requirement: Save edited steps

The library service MUST offer `saveSteps(opened, steps)` where `opened` is the recording as the editor loaded or last saved it and `steps` holds the new `events` and `durationMs`. Serialized per slug, it MUST read the recording again and refuse, writing nothing, when it differs from `opened` in any field. It MUST validate the recording with the new steps with the same parser that loading uses and MUST render the script before writing anything, so an invalid draft or an unsupported step writes nothing. On success it MUST rewrite `recording.json` and the regenerated `script.mjs` with temp file plus rename, keep every field other than `events`, `durationMs` and `updatedAt`, and return the recording as written, including its new `updatedAt`.

#### Scenario: Steps saved
- GIVEN recording `golden` with three events
- WHEN `saveSteps` stores two of them and a shorter duration
- THEN a reload returns those two events and that duration with the same name, slug, browser and createdAt
- AND `script.mjs` is regenerated from them

#### Scenario: Changed on disk
- GIVEN the editor opened `golden` and then its file was edited by hand
- WHEN `saveSteps` runs with the opened recording
- THEN it fails with a message that the recording changed on disk and nothing is written

#### Scenario: Invalid draft
- GIVEN steps with an event that has no `pageId`
- WHEN `saveSteps` runs
- THEN it fails with the loader's message and nothing is written

#### Scenario: Save twice
- GIVEN a successful `saveSteps`
- WHEN a second `saveSteps` runs with the recording the first one returned
- THEN it succeeds
