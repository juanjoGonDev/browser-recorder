import type { EditorChange } from './app-action.ts';
import type { EditorScreen } from './app-state.ts';
import type { EditableRecording } from './app-views.ts';

const SAVED = 'Saved.';

/** The steps of a recording as a draft of its own. */
export function draftOf({
  recording,
}: EditableRecording): EditorScreen['draft'] {
  return { events: recording.events, durationMs: recording.durationMs };
}

type Outcome<K extends EditorChange['kind']> = (
  screen: EditorScreen,
  change: Extract<EditorChange, { kind: K }>,
) => EditorScreen;

/** Both files agree with the draft: it is the new base. */
export const savedScreen: Outcome<'saved'> = (screen, change) => ({
  ...screen,
  opened: change.opened,
  draft: draftOf(change.opened),
  error: null,
  notice: SAVED,
});

/**
 * `recording.json` holds a state the draft is not, so it becomes the base and
 * the draft stays unsaved: undo and Esc still ask, and Save retries.
 */
export const partlySavedScreen: Outcome<'partly-saved'> = (screen, change) => ({
  ...screen,
  opened: change.opened,
  error: change.message,
  notice: null,
});

export const failedScreen: Outcome<'failed'> = (screen, change) => ({
  ...screen,
  error: change.message,
  notice: null,
});
