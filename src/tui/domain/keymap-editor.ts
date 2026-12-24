import type { EditorScreen } from './app-state.ts';
import { isTypingCondition } from './edit-condition-form.ts';
import { isTypingValues } from './reduce-editor-forms.ts';
import type { ConditionAction, Intent, PanelAction } from './intent.ts';
import type { KeyInput } from './key-input.ts';
import {
  ACCEPT,
  BACK,
  CONFIRM_KEYS,
  DISMISS,
  DOWN,
  LIST_KEYS,
  UP,
  RENAME_KEYS,
  SUBMIT,
  lookup,
  textOr,
  type KeyTable,
} from './key-tables.ts';

const TOGGLE_MOVE: Intent = { kind: 'toggle-move' };
const MOVE_UP: Intent = { kind: 'move-step', delta: -1 };
const MOVE_DOWN: Intent = { kind: 'move-step', delta: 1 };

function onCondition(action: ConditionAction): Intent {
  return { kind: 'edit-condition', action };
}

// No `q`: a stray key must never drop an unsaved draft.
const BROWSE_KEYS: KeyTable = {
  ...LIST_KEYS,
  a: { kind: 'begin-insert-step' },
  e: { kind: 'edit-step', target: 'value' },
  p: { kind: 'edit-step', target: 'pause' },
  m: TOGGLE_MOVE,
  d: { kind: 'delete-step' },
  i: { kind: 'branch-step', action: 'wrap' },
  x: { kind: 'branch-step', action: 'unwrap' },
  o: { kind: 'branch-step', action: 'other' },
  n: { kind: 'open-inputs' },
  b: { kind: 'bind-step' },
  f: { kind: 'workflow-step', action: 'pick' },
  l: { kind: 'workflow-step', action: 'repeat' },
  r: { kind: 'result-step', action: 'add' },
  v: { kind: 'result-step', action: 'preview' },
  u: { kind: 'undo' },
  s: { kind: 'save-edits' },
  escape: BACK,
};

// Shift is not told apart on named keys, so a move grabs the step instead.
const MOVE_KEYS: KeyTable = {
  up: MOVE_UP,
  k: MOVE_UP,
  down: MOVE_DOWN,
  j: MOVE_DOWN,
  m: TOGGLE_MOVE,
  return: TOGGLE_MOVE,
  escape: TOGGLE_MOVE,
};

// Left and right move the caret of a typed field, or cycle a choice.
const CONDITION_KEYS: KeyTable = {
  up: onCondition('previous'),
  down: onCondition('next'),
  tab: onCondition('next'),
  'ctrl+n': onCondition('add'),
  'ctrl+r': onCondition('remove'),
  return: SUBMIT,
  escape: BACK,
};
const CHOICE_KEYS: KeyTable = {
  ...CONDITION_KEYS,
  left: onCondition('cycle-back'),
  right: onCondition('cycle-forward'),
  ' ': onCondition('cycle-forward'),
};

function onPanel(action: PanelAction): Intent {
  return { kind: 'input-panel', action };
}

const PANEL_KEYS: KeyTable = {
  up: UP,
  k: UP,
  down: DOWN,
  j: DOWN,
  a: onPanel('add'),
  e: onPanel('edit'),
  return: onPanel('edit'),
  d: onPanel('delete'),
  escape: BACK,
};

type ModeKeys = {
  readonly [K in EditorScreen['mode']['kind']]: (
    screen: EditorScreen,
    key: KeyInput,
  ) => Intent | null;
};

function forForm(isTyping: boolean, key: KeyInput): Intent | null {
  return isTyping ? textOr(CONDITION_KEYS, key) : lookup(CHOICE_KEYS, key);
}

const ANSWER_KEYS: KeyTable = { a: ACCEPT, d: DISMISS, escape: BACK };
const ANSWER_PROMPT_KEYS: KeyTable = {
  return: ACCEPT,
  'ctrl+d': DISMISS,
  escape: BACK,
};

function forDialogAnswer(screen: EditorScreen, key: KeyInput): Intent | null {
  const isPrompt =
    screen.mode.kind === 'dialog-answer' && screen.mode.dialogType === 'prompt';
  return isPrompt ? textOr(ANSWER_PROMPT_KEYS, key) : lookup(ANSWER_KEYS, key);
}

const MODE_KEYS: ModeKeys = {
  browse: (_screen, key) => lookup(BROWSE_KEYS, key),
  move: (_screen, key) => lookup(MOVE_KEYS, key),
  edit: (_screen, key) => textOr(RENAME_KEYS, key),
  'insert-step': (_screen, key) => textOr(RENAME_KEYS, key),
  'confirm-discard': (_screen, key) => lookup(CONFIRM_KEYS, key),
  'confirm-delete': (_screen, key) => lookup(CONFIRM_KEYS, key),
  condition: (screen, key) =>
    forForm(
      screen.mode.kind === 'condition' && isTypingCondition(screen.mode.form),
      key,
    ),
  inputs: (_screen, key) => lookup(PANEL_KEYS, key),
  'input-form': (screen, key) => forForm(isTypingValues(screen), key),
  'bind-form': (screen, key) => forForm(isTypingValues(screen), key),
  'pick-form': (screen, key) => forForm(isTypingValues(screen), key),
  'result-form': (screen, key) => forForm(isTypingValues(screen), key),
  'dialog-answer': forDialogAnswer,
};

/** What a key means on the editor screen, mode by mode. */
export function forEditor(screen: EditorScreen, key: KeyInput): Intent | null {
  return MODE_KEYS[screen.mode.kind](screen, key);
}
