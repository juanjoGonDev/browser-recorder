# Design

## Decisions

1. **Use a generic JSON composer.** A type-specific form for every event would duplicate the recording schema and make each new event kind require a TUI feature change. A one-line JSON composer accepts all existing event kinds, including `if`, `pick-first`, and `repeat`, while the existing loader remains the sole validator.
2. **Insert after the selected block at its current tree level.** A nested selection remains inside its current branch. Inserting after an `if` or `repeat` header means after that whole block. In an empty recording, insert the first root step.
3. **Validate before committing.** Parse the JSON, build a candidate recording, ask the library loader check to validate the full candidate, then apply the same editor tree/tab-order checks as other edits. Invalid JSON, unsupported fields, broken references, or invalid page order leave the composer open with an inline error.
4. **Keep the draft model.** A successful insertion is one history entry, selects the new event, and returns to browse mode. It changes no file until the ordinary Save action. Undo removes the insertion.
5. **Do not echo typed values.** In the composer, redact JSON string values under `value`, `promptText`, and `defaultValue` in the rendered field, including partial values while the user is typing. The actual draft remains local as it already does for other fill edits.
6. **Preserve timing.** The event's supplied offset must pass the recording validator and tree rules. Existing offsets stay unchanged; duration is raised to include the inserted event or its nested block.
7. **Preserve causal follow-ups.** A new dialog, file upload, URL wait or other follow-up is allowed only when it has a triggering step and does not detach any existing follow-up. A context-free follow-up stays refused.

## Interaction

- `a` opens the event JSON field; Enter validates and inserts; Esc closes without changing the draft.
- The user can paste a complete compact or multiline JSON object using bracketed paste. Pasted newlines remain text and do not submit.
- `a` is available even when no step is selected, so an empty recording can be populated.
- The normal key hints, inline errors, Save, and Undo explain the rest of the flow.
