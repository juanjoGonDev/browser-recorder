import type { EditorScreen } from './app-state.ts';
import { isTypingCondition } from './editor-edits.ts';
import type { ConditionAction, Intent } from './intent.ts';
import type { KeyInput } from './key-input.ts';
import {
  BACK,
  CONFIRM_KEYS,
  LIST_KEYS,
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
  e: { kind: 'edit-step', target: 'value' },
  p: { kind: 'edit-step', target: 'pause' },
  m: TOGGLE_MOVE,
  d: { kind: 'delete-step' },
  i: { kind: 'branch-step', action: 'wrap' },
  x: { kind: 'branch-step', action: 'unwrap' },
  o: { kind: 'branch-step', action: 'other' },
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
};

/** What a key means on the editor screen, mode by mode. */
export function forEditor(screen: EditorScreen, key: KeyInput): Intent | null {
  switch (screen.mode.kind) {
    case 'browse':
      return lookup(BROWSE_KEYS, key);
    case 'move':
      return lookup(MOVE_KEYS, key);
    case 'edit':
      return textOr(RENAME_KEYS, key);
    case 'confirm-discard':
    case 'confirm-delete':
      return lookup(CONFIRM_KEYS, key);
    case 'condition':
      return isTypingCondition(screen.mode.form)
        ? textOr(CONDITION_KEYS, key)
        : lookup(CHOICE_KEYS, key);
  }
}
