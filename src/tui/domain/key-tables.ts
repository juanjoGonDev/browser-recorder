import type { Intent } from './intent.ts';
import { keyId, typedCharacter, type KeyInput } from './key-input.ts';

export type KeyTable = Readonly<Record<string, Intent>>;

export const QUIT: Intent = { kind: 'quit' };
export const BACK: Intent = { kind: 'cancel' };
export const SUBMIT: Intent = { kind: 'submit' };
export const NO: Intent = { kind: 'answer-confirm', isYes: false };
export const UP: Intent = { kind: 'move-selection', delta: -1 };
export const DOWN: Intent = { kind: 'move-selection', delta: 1 };
export const OPEN_MENU: Intent = { kind: 'open', target: 'main-menu' };
export const OPEN_LIBRARY: Intent = { kind: 'open', target: 'library' };
export const SWITCH_FIELD: Intent = { kind: 'switch-field' };
export const ACCEPT: Intent = { kind: 'respond-dialog', action: 'accept' };
export const DISMISS: Intent = { kind: 'respond-dialog', action: 'dismiss' };

export const LIST_KEYS: KeyTable = {
  up: UP,
  k: UP,
  down: DOWN,
  j: DOWN,
  pageup: { kind: 'page-selection', direction: 'up' },
  pagedown: { kind: 'page-selection', direction: 'down' },
};

export const FORM_KEYS: KeyTable = {
  tab: SWITCH_FIELD,
  up: SWITCH_FIELD,
  down: SWITCH_FIELD,
  return: SUBMIT,
  escape: BACK,
};

export const PICKER_KEYS: KeyTable = {
  ...FORM_KEYS,
  left: { kind: 'cycle-option', delta: -1 },
  right: { kind: 'cycle-option', delta: 1 },
};

export const RENAME_KEYS: KeyTable = { return: SUBMIT, escape: BACK };

/** Anything but an explicit `y` means no. */
export const CONFIRM_KEYS: KeyTable = {
  y: { kind: 'answer-confirm', isYes: true },
  n: NO,
  return: NO,
  escape: NO,
};

const EDIT_KEYS: KeyTable = {
  left: { kind: 'edit-text', edit: { kind: 'move', direction: 'left' } },
  right: { kind: 'edit-text', edit: { kind: 'move', direction: 'right' } },
  backspace: { kind: 'edit-text', edit: { kind: 'backspace' } },
  'ctrl+u': { kind: 'edit-text', edit: { kind: 'clear-line' } },
};

export function lookup(table: KeyTable, key: KeyInput): Intent | null {
  return Object.hasOwn(table, keyId(key)) ? (table[keyId(key)] ?? null) : null;
}

/** Text editing keys: the table first, then any typed character. */
function edit(key: KeyInput): Intent | null {
  const fromTable = lookup(EDIT_KEYS, key);
  if (fromTable !== null) return fromTable;
  const text = typedCharacter(key);
  return text === null
    ? null
    : { kind: 'edit-text', edit: { kind: 'insert', text } };
}

export function textOr(table: KeyTable, key: KeyInput): Intent | null {
  return lookup(table, key) ?? edit(key);
}
