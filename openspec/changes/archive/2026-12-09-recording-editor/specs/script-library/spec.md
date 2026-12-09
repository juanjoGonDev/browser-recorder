# Delta for script-library

## ADDED Requirements

### Requirement: Save edited steps

The library service MUST offer `openForEdit(folder)` and `saveSteps(opened, steps)`. `openForEdit` MUST read the recording in the Library folder `folder` and return that folder, the file's content as read, unknown keys included, and the parsed recording. `saveSteps` takes what `openForEdit` or the previous `saveSteps` returned and `steps` with the new `events` and `durationMs`. Serialized per folder, it MUST read the file in that same folder again, whatever `slug` the file holds, and refuse, writing nothing, unless its content equals the content opened in every key, keys the loader does not know included, or already equals the recording being saved apart from `updatedAt`, so a save whose `recording.json` landed and whose `script.mjs` did not can be retried. It MUST validate the recording with the new steps with the same parser that loading uses and MUST render the script before writing anything, so an invalid draft or an unsupported step writes nothing. On success it MUST rewrite `recording.json` and the regenerated `script.mjs` in that folder with temp file plus rename, keep every field other than `events`, `durationMs` and `updatedAt`, and return the folder, the content as written and the recording as written, including its new `updatedAt`.

#### Scenario: Steps saved
- GIVEN recording `golden` with three events
- WHEN `saveSteps` stores two of them and a shorter duration
- THEN a reload returns those two events and that duration with the same name, slug, browser and createdAt
- AND `script.mjs` is regenerated from them

#### Scenario: Changed on disk
- GIVEN the editor opened `golden` and then its file was edited by hand
- WHEN `saveSteps` runs with the opened recording
- THEN it fails with a message that the recording changed on disk and nothing is written

#### Scenario: Unknown key edited by hand
- GIVEN the editor opened `golden` and then a key the loader does not know was added to its file
- WHEN `saveSteps` runs with the opened recording
- THEN it fails as changed on disk and the added key is kept

#### Scenario: Folder and slug differ
- GIVEN folder `golden-copy` holds a copy of folder `golden`, slug `golden` included
- WHEN the editor opens `golden-copy` and saves
- THEN only `golden-copy` changes

#### Scenario: Retry after a half-written save
- GIVEN a save wrote `recording.json` and then failed to write `script.mjs`
- WHEN the same steps are saved again from the same opened recording
- THEN the save succeeds and `script.mjs` is regenerated

#### Scenario: Invalid draft
- GIVEN steps with an event that has no `pageId`
- WHEN `saveSteps` runs
- THEN it fails with the loader's message and nothing is written

#### Scenario: Save twice
- GIVEN a successful `saveSteps`
- WHEN a second `saveSteps` runs with what the first one returned
- THEN it succeeds
