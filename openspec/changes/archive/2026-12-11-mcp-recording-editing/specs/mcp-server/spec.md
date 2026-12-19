# Delta for mcp-server: editing recordings

## MODIFIED Requirements

### Requirement: Tools

`tools/list` MUST return `list_recordings`, `describe_recording`, `replay_recording`, `get_last_run`, `get_recording`, `inspect_page`, `get_editing_guide`, `validate_recording`, `update_recording` and `undo_last_change`, each with an input schema, an output schema, annotations and the permissions it needs in its description. A call MUST return `structuredContent` plus the same JSON as text. An unknown tool MUST get -32602; invalid arguments, invalid inputs, an invalid or stale edit, an undo that cannot apply, an unknown or ambiguous recording and a replay or inspection that cannot start MUST be tool errors (`isError: true`). A replay that ran and failed, found nothing or was cancelled MUST be a successful call whose result says so. Once a replay or inspection call is cancelled the server MUST NOT start a browser for it.
(Previously: seven tools; no edits.)

#### Scenario: Describe never leaks a typed value
- GIVEN a recording that fills a password and visits a URL with a query string
- WHEN `describe_recording` is called
- THEN the steps list kinds and targets without the value or the query string

#### Scenario: Replay result
- GIVEN a granted client
- WHEN `replay_recording` runs a recording that fails at step 3
- THEN the call succeeds with status `failed`, error code `step-failed`, the step index, kind and redacted target, and the run folder

#### Scenario: One replay at a time per server process
- GIVEN a replay or an inspection in progress in one server process
- WHEN another `replay_recording` or `inspect_page` arrives at the same process
- THEN it is a tool error saying a replay is already running in this server process

#### Scenario: Cancelled request
- GIVEN a replay started by request 7
- WHEN `notifications/cancelled` names request 7
- THEN the replay is cancelled and no response is sent for request 7

#### Scenario: Last run
- GIVEN a recording with saved runs
- WHEN `get_last_run` is called
- THEN the newest readable run log is returned in the replay result shape, or `run: null` when there is none

### Requirement: Activity log

Every call to a known tool MUST append one entry: time, client name, tool,
outcome (`ok`, `denied` or `error`) and a summary from a fixed vocabulary
(counts, a known slug, a run status and step number, a revision, `valid`,
`invalid`, `updated`, `undone`, `stale`). No argument value, no step content
and no error text MUST be written. The log MUST stay bounded.
(Previously: no edit vocabulary.)

#### Scenario: Denied call logged without arguments
- GIVEN a denied `replay_recording` call for `"secret search"`
- WHEN it is logged
- THEN the entry holds the client, the tool and `denied`, and not the argument

#### Scenario: Update logged without content
- GIVEN an `update_recording` call that changes three steps of `book-dentist`
- WHEN it is logged
- THEN the summary is `book-dentist: updated, 3 changed` and holds no step content

## ADDED Requirements

### Requirement: Edit payload

`validate_recording` and `update_recording` (permission `edit`) MUST take `recording` (name or slug), `revision` (from `get_recording`), `events` (the complete step tree) and `inputs` (the complete input declarations); `update_recording` MAY take a `note` of at most 200 characters for the history. Each tool MUST replace the steps and inputs as a whole; every other field of the recording MUST stay as it is, and `durationMs` MUST be raised to the greatest step offset when a step passes it. A step's `index` MUST be ignored except as a hint for the diff. The payload MUST be at most 900 KiB and 2000 steps.

#### Scenario: Other fields untouched
- GIVEN a recording with a browser and a certificate assigned
- WHEN an update changes only its steps
- THEN its name, browser, certificate and start URL are unchanged

### Requirement: Strict step validation

Every step a client sends MUST pass, in addition to the loader's rules, a strict check of its kind: known keys only, every required key present with its type, string lengths within the contract limits, `offsetMs` an integer from 0, `pageId` naming the first page or a page opened by an earlier step in run order, URLs with the `http` or `https` scheme only, locators of a known kind with non-empty text, and the limits of conditions, inputs, `pick-first` and `repeat`. A refusal MUST list up to 20 problems, at most one per step, each with its field path (`events[4].body[0].target.locator.text`) and what is expected.

#### Scenario: Unknown key
- GIVEN a click with an extra key `script`
- WHEN it is validated
- THEN the problem is `events[2].script: is not a known field of a click step`

#### Scenario: Unsafe URL
- GIVEN a goto to `javascript:alert(1)`
- WHEN it is validated
- THEN the problem names `events[0].url` and says only http and https are allowed

#### Scenario: Several problems at once
- GIVEN two steps with problems
- WHEN they are validated
- THEN both problems are returned, each with its path

### Requirement: Masked values in edits

A masked placeholder `{ "masked": "<index>/<field>" }` MUST be accepted only where the same kind of field held it in the revision `get_recording` returned (a fill value for a fill value, a URL for a URL), in a whole field, never inside a template or condition. A placeholder for a sensitive fill value MUST stay in a sensitive fill, and the page it fills MUST be on the same origin as where it was recorded. The stored value MUST be written back unchanged and MUST never appear in any result. A placeholder that names no masked field of that revision, or breaks these rules, MUST be refused with its path. A masked value that the payload no longer uses MUST be reported as a warning naming the step it came from.

#### Scenario: Password kept through an edit
- GIVEN `get_recording` returned the password fill as `{ "masked": "3/value" }`
- WHEN an update moves that fill to position 5 with the same placeholder
- THEN the stored password is written back unchanged and the result does not contain it

#### Scenario: Password moved to another site
- GIVEN the same placeholder
- WHEN an update puts it in a fill after a goto to another origin
- THEN it is refused with the fill's path and nothing is written

#### Scenario: Password dropped
- GIVEN an update without the password fill
- WHEN it is validated
- THEN it is valid with the warning that the masked value of step 3 is no longer used

### Requirement: Validate without writing

`validate_recording` MUST resolve placeholders and run every check `update_recording` runs, including rendering the script, and MUST NOT write anything. It MUST return `isValid`, the current revision, `problems`, `warnings` and `diff`. The diff MUST list removed, added and changed steps as described rows (`+ 4 repeat ≤12 until visible "slot"`), at most 200 lines, with values shown as in `describe_recording`, never a masked value.

#### Scenario: Valid proposal
- GIVEN a proposal that wraps "Next month" in a repeat
- WHEN it is validated
- THEN `isValid` is true, nothing is written, and the diff shows the repeat added and the click moved into it

### Requirement: Update with revision check

`update_recording` MUST refuse, writing nothing, when `revision` differs from the recording's current revision, returning `stale` and the current revision. Otherwise it MUST validate as `validate_recording` does, refuse invalid payloads with their problems, add the current steps, inputs and duration to the recording's history, write `recording.json` and the regenerated `script.mjs`, and return the new revision, the warnings and the diff. The whole sequence MUST hold the recording's cross-process lock.

#### Scenario: Stale revision
- GIVEN the owner saved the recording in the TUI after the client read it
- WHEN the client updates with the old revision
- THEN it is refused as stale with the current revision and nothing is written

#### Scenario: Update
- GIVEN a valid proposal at the current revision
- WHEN it is applied
- THEN `recording.json` and `script.mjs` hold it, the history holds the previous version, and the result carries the new revision

### Requirement: Undo the last change

`undo_last_change` (permission `edit`) MUST take a recording and put back the steps, inputs and duration from before this client's newest change to it that was not undone, only when the recording is still at the revision that change produced; otherwise it MUST refuse, writing nothing, and say that the owner can restore any version in the TUI. An undo MUST itself be added to the history. Repeated calls MUST walk back through this client's earlier changes under the same rule.

#### Scenario: Undo
- GIVEN a client's update to `book-dentist`
- WHEN it calls `undo_last_change`
- THEN the recording is back at the previous steps and inputs and `script.mjs` is regenerated

#### Scenario: Changed since
- GIVEN a client's update followed by an owner save in the TUI
- WHEN the client calls `undo_last_change`
- THEN it is refused and nothing is written
