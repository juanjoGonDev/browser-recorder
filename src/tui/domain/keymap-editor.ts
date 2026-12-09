import type { EditorScreen } from './app-state.ts';
import type { Intent } from './intent.ts';
import type { KeyInput } from './key-input.ts';
import {
  BACK,
  CONFIRM_KEYS,
  LIST_KEYS,
  RENAME_KEYS,
  lookup,
  textOr,
  type KeyTable,
} from './key-tables.ts';

const TOGGLE_MOVE: Intent = { kind: 'toggle-move' };
const MOVE_UP: Intent = { kind: 'move-step', delta: -1 };
const MOVE_DOWN: Intent = { kind: 'move-step', delta: 1 };

// No `q`: a stray key must never drop an unsaved draft.
const BROWSE_KEYS: KeyTable = {
  ...LIST_KEYS,
  e: { kind: 'edit-step', target: 'value' },
  p: { kind: 'edit-step', target: 'pause' },
  m: TOGGLE_MOVE,
  d: { kind: 'delete-step' },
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
      return lookup(CONFIRM_KEYS, key);
  }
}
