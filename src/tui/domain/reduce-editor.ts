import type { EditorChange } from './app-action.ts';
import type { AppState, EditorMode, EditorScreen } from './app-state.ts';
import type { EditableRecording } from './app-views.ts';
import { beginEdit, editedDraft } from './editor-edits.ts';
import { deleteStep, moveStep, type StepDraft } from './edit-steps.ts';
import type { TextEdit } from './intent.ts';
import { moveCursor, pageCursor, refitCursor } from './list-window.ts';
import { describePageProblem, pageOrderProblem } from './page-order.ts';
import { updateScreen } from './screen-update.ts';
import { applyEdit } from './text-input.ts';

/** Enough to walk back a long session; older drafts are dropped. */
const UNDO_LIMIT = 100;
const BROWSE: EditorMode = { kind: 'browse' };
const NOTHING_TO_UNDO = 'Nothing to undo.';
const SAVED = 'Saved.';

type Handler<K extends EditorChange['kind']> = (
  screen: EditorScreen,
  change: Extract<EditorChange, { kind: K }>,
  rows: number,
) => EditorScreen;

/** Undoing every change counts as clean: undo restores the very arrays. */
export function isDirty(screen: EditorScreen): boolean {
  const { draft } = screen;
  const { recording } = screen.opened;
  return (
    draft.events !== recording.events ||
    draft.durationMs !== recording.durationMs
  );
}

function draftOf({ recording }: EditableRecording): StepDraft {
  return { events: recording.events, durationMs: recording.durationMs };
}

export function editorOpened(
  state: AppState,
  opened: EditableRecording,
): AppState {
  return {
    ...state,
    screen: {
      kind: 'editor',
      opened,
      draft: draftOf(opened),
      history: [],
      cursor: { selected: 0, top: 0 },
      mode: BROWSE,
      error: null,
      notice: null,
    },
  };
}

function onEditor(
  state: AppState,
  update: (screen: EditorScreen) => EditorScreen,
): AppState {
  return updateScreen(state, 'editor', update);
}

function remember(screen: EditorScreen): readonly StepDraft[] {
  return [...screen.history, screen.draft].slice(-UNDO_LIMIT);
}

function withDraft(
  screen: EditorScreen,
  draft: StepDraft,
  rows: number,
): EditorScreen {
  const size = { count: draft.events.length, rows };
  return {
    ...screen,
    draft,
    cursor: refitCursor(screen.cursor, size),
    error: null,
    notice: null,
  };
}

/** The draft replaces the current one, which goes on the undo stack. */
function commitDraft(
  screen: EditorScreen,
  draft: StepDraft,
  rows: number,
): EditorScreen {
  return { ...withDraft(screen, draft, rows), history: remember(screen) };
}

/**
 * A step on a tab before it opens or after it closes breaks the script. Only
 * a draft that was sound when opened is held to it, so an odd hand-edited
 * file stays editable.
 */
function orderRefusal(screen: EditorScreen, draft: StepDraft): string | null {
  const problem = pageOrderProblem(draft.events);
  const wasSound = pageOrderProblem(screen.opened.recording.events) === null;
  return problem !== null && wasSound ? describePageProblem(problem) : null;
}

const deleteSelected: Handler<'delete-step'> = (screen, _change, rows) => {
  const draft = deleteStep(screen.draft, screen.cursor.selected);
  if (screen.mode.kind !== 'browse' || draft === screen.draft) return screen;
  const refusal = orderRefusal(screen, draft);
  if (refusal !== null) return { ...screen, error: refusal, notice: null };
  return commitDraft(screen, draft, rows);
};

const toggleMove: Handler<'toggle-move'> = (screen) => {
  if (screen.mode.kind === 'move') return { ...screen, mode: BROWSE };
  if (screen.mode.kind !== 'browse' || screen.draft.events.length === 0) {
    return screen;
  }
  return {
    ...screen,
    mode: { kind: 'move', hasMoved: false },
    error: null,
    notice: null,
  };
};

/** The first actual move of a grab saves the draft once for undo. */
const moveSelected: Handler<'move-step'> = (screen, change, rows) => {
  const { mode, cursor } = screen;
  const draft = moveStep(screen.draft, cursor.selected, change.delta);
  if (mode.kind !== 'move' || draft === screen.draft) return screen;
  const refusal = orderRefusal(screen, draft);
  if (refusal !== null) return { ...screen, error: refusal };
  const size = { count: draft.events.length, rows };
  return {
    ...screen,
    draft,
    history: mode.hasMoved ? screen.history : remember(screen),
    cursor: moveCursor(cursor, change.delta, size),
    mode: { kind: 'move', hasMoved: true },
    error: null,
    notice: null,
  };
};

const undo: Handler<'undo'> = (screen, _change, rows) => {
  const previous = screen.history.at(-1);
  if (screen.mode.kind !== 'browse') return screen;
  if (previous === undefined) {
    return { ...screen, error: null, notice: NOTHING_TO_UNDO };
  }
  return {
    ...withDraft(screen, previous, rows),
    history: screen.history.slice(0, -1),
  };
};

/** An invalid value keeps the field open; an unchanged one adds no undo. */
const applyEditField: Handler<'apply-edit'> = (screen, _change, rows) => {
  const edited = editedDraft(screen);
  if (edited === null) return screen;
  if (!edited.isValid) return { ...screen, error: edited.message };
  const closed: EditorScreen = { ...screen, mode: BROWSE, error: null };
  if (edited.value === screen.draft) return closed;
  return commitDraft(closed, edited.value, rows);
};

const HANDLERS: { readonly [K in EditorChange['kind']]: Handler<K> } = {
  'delete-step': deleteSelected,
  'toggle-move': toggleMove,
  'move-step': moveSelected,
  'begin-edit': (screen, change) => beginEdit(screen, change.target),
  'apply-edit': applyEditField,
  undo,
  'request-discard': (screen) => ({
    ...screen,
    mode: { kind: 'confirm-discard' },
  }),
  'close-mode': (screen) => ({ ...screen, mode: BROWSE, error: null }),
  saved: (screen, change) => ({
    ...screen,
    opened: change.opened,
    draft: draftOf(change.opened),
    error: null,
    notice: SAVED,
  }),
  failed: (screen, change) => ({
    ...screen,
    error: change.message,
    notice: null,
  }),
  notice: (screen, change) => ({
    ...screen,
    error: null,
    notice: change.message,
  }),
};

/** One editor change; a late change for a screen already left is dropped. */
export function reduceEditor(state: AppState, change: EditorChange): AppState {
  const handler = HANDLERS[change.kind] as Handler<EditorChange['kind']>;
  return onEditor(state, (screen) => handler(screen, change, state.listRows));
}

export function editEditorText(state: AppState, edit: TextEdit): AppState {
  return onEditor(state, (screen) => {
    const { mode } = screen;
    if (mode.kind !== 'edit') return screen;
    const input = applyEdit(mode.input, edit);
    return { ...screen, mode: { ...mode, input }, error: null };
  });
}

/** The selection moves only while browsing; a move grabs it instead. */
function browseCursor(
  state: AppState,
  move: (screen: EditorScreen) => EditorScreen['cursor'],
): AppState {
  return onEditor(state, (screen) =>
    screen.mode.kind === 'browse'
      ? { ...screen, cursor: move(screen), error: null, notice: null }
      : screen,
  );
}

export function moveEditorCursor(state: AppState, delta: number): AppState {
  return browseCursor(state, (screen) =>
    moveCursor(screen.cursor, delta, {
      count: screen.draft.events.length,
      rows: state.listRows,
    }),
  );
}

export function pageEditorCursor(
  state: AppState,
  direction: 'up' | 'down',
): AppState {
  return browseCursor(state, (screen) =>
    pageCursor(screen.cursor, direction, {
      count: screen.draft.events.length,
      rows: state.listRows,
    }),
  );
}

export function resizeEditor(state: AppState, listRows: number): AppState {
  return onEditor(state, (screen) => ({
    ...screen,
    cursor: refitCursor(screen.cursor, {
      count: screen.draft.events.length,
      rows: listRows,
    }),
  }));
}
