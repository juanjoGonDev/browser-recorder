import { flattenSteps } from '../../shared/domain/recording-event.ts';
import type { EditorChange } from './app-action.ts';
import type { AppState, EditorScreen } from './app-state.ts';
import type { EditableRecording } from './app-views.ts';
import { editCondition, editConditionText } from './edit-condition-form.ts';
import { bodyRefusal } from './edit-workflow-steps.ts';
import { beginEdit, editedDraft } from './editor-edits.ts';
import { deleteStep, moveStep, stepAt } from './edit-steps.ts';
import { insertStep } from './insert-step.ts';
import type { TextEdit } from './intent.ts';
import { moveCursor, pageCursor, refitCursor } from './list-window.ts';
import {
  declaredInputs,
  draftOf,
  failedScreen,
  partlySavedScreen,
  savedScreen,
} from './step-navigation.ts';
import {
  beginBind,
  beginResult,
  isValuesMode,
  isValuesScreen,
  modeAfter,
  movePanel,
  openInputs,
  panelChange,
  valuesAction,
  valuesText,
} from './reduce-editor-forms.ts';
import {
  branchStep,
  commitInsertedTreeEdit,
  orderRefusal,
  treeRefusal,
  workflowStep,
} from './reduce-editor-tree.ts';
import { askDialog, answerDialog } from './reduce-editor-dialog.ts';
import { updateScreen } from './screen-update.ts';
import {
  BROWSE,
  commitDraft,
  countOf,
  remember,
  withDraft,
  type Handler,
} from './editor-commit.ts';
import { applyEdit, emptyField } from './text-input.ts';

const NOTHING_TO_UNDO = 'Nothing to undo.';
/** Undoing every change counts as clean: undo restores the very arrays. */
export function isDirty(screen: EditorScreen): boolean {
  const { draft } = screen;
  const { recording } = screen.opened;
  return (
    draft.events !== recording.events ||
    draft.durationMs !== recording.durationMs ||
    draft.inputs !== declaredInputs(recording)
  );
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

function deleteAt(screen: EditorScreen, rows: number): EditorScreen {
  const draft = deleteStep(screen.draft, screen.cursor.selected);
  if (draft === screen.draft) return { ...screen, mode: BROWSE };
  const refusal = orderRefusal(screen, draft);
  if (refusal !== null) {
    return { ...screen, mode: BROWSE, error: refusal, notice: null };
  }
  return commitDraft({ ...screen, mode: BROWSE }, draft, rows);
}

/** An `if` with steps inside asks first: they all go with it. */
const deleteSelected: Handler<'delete-step'> = (screen, _change, rows) => {
  const event = stepAt(screen.draft.events, screen.cursor.selected);
  if (screen.mode.kind !== 'browse' || event === undefined) return screen;
  const count = flattenSteps([event]).length - 1;
  if (count === 0) return deleteAt(screen, rows);
  return { ...screen, mode: { kind: 'confirm-delete', count }, notice: null };
};

const confirmDelete: Handler<'confirm-delete'> = (screen, change, rows) => {
  if (screen.mode.kind !== 'confirm-delete') return screen;
  return change.isYes ? deleteAt(screen, rows) : { ...screen, mode: BROWSE };
};

const toggleMove: Handler<'toggle-move'> = (screen) => {
  if (screen.mode.kind === 'move') return { ...screen, mode: BROWSE };
  if (screen.mode.kind !== 'browse' || countOf(screen.draft) === 0) {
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
  if (mode.kind !== 'move') return screen;
  const edit = moveStep(screen.draft, cursor.selected, change.delta);
  if (edit === null) {
    const reason = bodyRefusal(screen.draft, cursor.selected, change.delta);
    return reason === null ? screen : { ...screen, error: reason };
  }
  const refusal = treeRefusal(screen, edit.draft);
  if (refusal !== null) return { ...screen, error: refusal };
  const size = { count: countOf(edit.draft), rows };
  return {
    ...screen,
    draft: edit.draft,
    history: mode.hasMoved ? screen.history : remember(screen),
    cursor: refitCursor({ ...cursor, selected: edit.selected }, size),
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
  const mode = modeAfter(screen, edited.value);
  const closed: EditorScreen = { ...screen, mode, error: null };
  if (edited.value === screen.draft) return closed;
  return commitDraft(closed, edited.value, rows);
};

const beginInsertStep: Handler<'begin-insert-step'> = (screen) =>
  screen.mode.kind !== 'browse'
    ? screen
    : {
        ...screen,
        mode: { kind: 'insert-step', input: emptyField() },
        error: null,
        notice: null,
      };

const insertSelectedStep: Handler<'insert-step'> = (screen, change, rows) => {
  if (screen.mode.kind !== 'insert-step') return screen;
  const edit = insertStep(screen.draft, screen.cursor.selected, change.event);
  if (edit === null)
    return { ...screen, error: 'Select a step to insert after.' };
  return commitInsertedTreeEdit(screen, edit, rows);
};

const HANDLERS: { readonly [K in EditorChange['kind']]: Handler<K> } = {
  'begin-insert-step': beginInsertStep,
  'insert-step': insertSelectedStep,
  'insert-error': (screen, change) =>
    screen.mode.kind === 'insert-step'
      ? { ...screen, error: change.message, notice: null }
      : screen,
  'delete-step': deleteSelected,
  'confirm-delete': confirmDelete,
  'branch-step': branchStep,
  'workflow-step': workflowStep,
  'edit-condition': (screen, change) =>
    isValuesScreen(screen)
      ? valuesAction(screen, change.action)
      : editCondition(screen, change.action),
  'open-inputs': (screen) => openInputs(screen),
  panel: panelChange,
  'begin-bind': (screen) => beginBind(screen),
  'begin-result': (screen) => beginResult(screen),
  'ask-dialog': askDialog,
  'answer-dialog': answerDialog,
  'toggle-move': toggleMove,
  'move-step': moveSelected,
  'begin-edit': (screen, change) => beginEdit(screen, change.target),
  'apply-edit': applyEditField,
  undo,
  'request-discard': (screen) => ({
    ...screen,
    mode: { kind: 'confirm-discard' },
  }),
  'close-mode': (screen) => ({
    ...screen,
    mode: modeAfter(screen, screen.draft),
    error: null,
  }),
  saved: savedScreen,
  'partly-saved': partlySavedScreen,
  failed: failedScreen,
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
    if (mode.kind === 'condition') {
      const form = editConditionText(mode.form, edit);
      return { ...screen, mode: { ...mode, form }, error: null };
    }
    if (isValuesMode(mode)) {
      return valuesText(screen, edit);
    }
    if (mode.kind === 'dialog-answer') {
      if (mode.dialogType !== 'prompt') return screen;
      return {
        ...screen,
        mode: { ...mode, input: applyEdit(mode.input, edit) },
      };
    }
    if (mode.kind === 'insert-step') {
      return {
        ...screen,
        mode: { ...mode, input: applyEdit(mode.input, edit) },
        error: null,
      };
    }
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
  const panel = onEditor(state, (screen) => movePanel(screen, delta));
  return browseCursor(panel, (screen) =>
    moveCursor(screen.cursor, delta, {
      count: countOf(screen.draft),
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
      count: countOf(screen.draft),
      rows: state.listRows,
    }),
  );
}

export function resizeEditor(state: AppState, listRows: number): AppState {
  return onEditor(state, (screen) => ({
    ...screen,
    cursor: refitCursor(screen.cursor, {
      count: countOf(screen.draft),
      rows: listRows,
    }),
  }));
}
