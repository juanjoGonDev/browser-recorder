import { MAX_BRANCH_DEPTH } from '../../shared/domain/condition.ts';
import { flattenSteps } from '../../shared/domain/recording-event.ts';
import type { EditorChange } from './app-action.ts';
import type { AppState, EditorMode, EditorScreen } from './app-state.ts';
import type { EditableRecording } from './app-views.ts';
import {
  beginEdit,
  defaultCondition,
  editCondition,
  editConditionText,
  editedDraft,
} from './editor-edits.ts';
import {
  deleteStep,
  moveStep,
  sendToOtherBranch,
  stepAt,
  unwrapStep,
  wrapStep,
  type StepDraft,
  type TreeEdit,
} from './edit-steps.ts';
import { isViewOnly, refusesChange, VIEW_ONLY_NOTICE } from './editor-guard.ts';
import type { BranchAction, TextEdit } from './intent.ts';
import { moveCursor, pageCursor, refitCursor } from './list-window.ts';
import {
  describePageProblem,
  describeSeparation,
  pageOrderProblem,
  separatedFollowUp,
} from '../../shared/domain/page-order.ts';
import {
  draftOf,
  failedScreen,
  partlySavedScreen,
  savedScreen,
} from './step-navigation.ts';
import { updateScreen } from './screen-update.ts';
import { applyEdit } from './text-input.ts';

/** Enough to walk back a long session; older drafts are dropped. */
const UNDO_LIMIT = 100;
const BROWSE: EditorMode = { kind: 'browse' };
const NOTHING_TO_UNDO = 'Nothing to undo.';
const BRANCH_REFUSALS: Readonly<Record<BranchAction, string>> = {
  wrap: `An if nests at most ${String(MAX_BRANCH_DEPTH)} deep.`,
  unwrap: 'Select an if to unwrap it.',
  other: 'Select a step inside an if to send it to its other branch.',
};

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
      notice: isViewOnly(opened.recording.events) ? VIEW_ONLY_NOTICE : null,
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

/** Steps are counted in run order, every branch included. */
function countOf(draft: StepDraft): number {
  return flattenSteps(draft.events).length;
}

function withDraft(
  screen: EditorScreen,
  draft: StepDraft,
  rows: number,
): EditorScreen {
  const size = { count: countOf(draft), rows };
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

/** The reason an edit is refused: broken tab order or a lost trigger. */
function treeRefusal(screen: EditorScreen, draft: StepDraft): string | null {
  const order = orderRefusal(screen, draft);
  if (order !== null) return order;
  const index = separatedFollowUp(screen.draft.events, draft.events);
  return index === null ? null : describeSeparation(index);
}

/** A tree edit, refused when it would break the order of the tabs. */
function commitTreeEdit(
  screen: EditorScreen,
  edit: TreeEdit,
  rows: number,
): EditorScreen {
  const refusal = treeRefusal(screen, edit.draft);
  if (refusal !== null) return { ...screen, error: refusal, notice: null };
  const cursor = { ...screen.cursor, selected: edit.selected };
  return commitDraft({ ...screen, cursor }, edit.draft, rows);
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

const branchStep: Handler<'branch-step'> = (screen, change, rows) => {
  const { draft, cursor } = screen;
  const event = stepAt(draft.events, cursor.selected);
  if (screen.mode.kind !== 'browse' || event === undefined) return screen;
  const edit = {
    wrap: () =>
      wrapStep(draft, cursor.selected, defaultCondition(event, draft.events)),
    unwrap: () => unwrapStep(draft, cursor.selected),
    other: () => sendToOtherBranch(draft, cursor.selected),
  }[change.action]();
  if (edit === null) {
    return { ...screen, error: BRANCH_REFUSALS[change.action], notice: null };
  }
  return commitTreeEdit(screen, edit, rows);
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
  if (edit === null) return screen;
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
  const closed: EditorScreen = { ...screen, mode: BROWSE, error: null };
  if (edited.value === screen.draft) return closed;
  return commitDraft(closed, edited.value, rows);
};

const HANDLERS: { readonly [K in EditorChange['kind']]: Handler<K> } = {
  'delete-step': deleteSelected,
  'confirm-delete': confirmDelete,
  'branch-step': branchStep,
  'edit-condition': (screen, change) => editCondition(screen, change.action),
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
  return onEditor(state, (screen) => {
    const { events } = screen.opened.recording;
    if (!refusesChange(events, change.kind)) {
      return handler(screen, change, state.listRows);
    }
    return { ...screen, error: null, notice: VIEW_ONLY_NOTICE };
  });
}

export function editEditorText(state: AppState, edit: TextEdit): AppState {
  return onEditor(state, (screen) => {
    const { mode } = screen;
    if (mode.kind === 'condition') {
      const form = editConditionText(mode.form, edit);
      return { ...screen, mode: { ...mode, form }, error: null };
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
  return browseCursor(state, (screen) =>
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
