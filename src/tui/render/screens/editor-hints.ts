import type { EditorMode } from '../../domain/app-state.ts';
import type { KeyHint } from '../status-bar.ts';

/** The key hints of the editor: browsing, and one set per other mode. */
export const SELECT: KeyHint = { key: '↑↓', label: 'select' };
export const UNWRAP: KeyHint = { key: 'x', label: 'unwrap' };
export const OTHER: KeyHint = { key: 'o', label: 'other' };
export const UNDO: KeyHint = { key: 'u', label: 'undo' };
export const BROWSE_HINTS: readonly KeyHint[] = [
  SELECT,
  { key: 'e', label: 'edit' },
  { key: 'p', label: 'pause' },
  { key: 'm', label: 'move' },
  { key: 'i', label: 'if' },
  { key: 'd', label: 'del' },
  UNDO,
  { key: 's', label: 'save' },
  { key: 'esc', label: 'back' },
];
export const WRAP_AT = BROWSE_HINTS.findIndex((hint) => hint.key === 'i') + 1;
type ModeKind = Exclude<EditorMode['kind'], 'browse'>;
export const HINTS: Readonly<Record<ModeKind, readonly KeyHint[]>> = {
  move: [
    { key: '↑↓', label: 'move' },
    { key: 'enter', label: 'drop' },
  ],
  edit: [
    { key: 'enter', label: 'apply' },
    { key: 'esc', label: 'cancel' },
  ],
  'confirm-discard': [
    { key: 'y', label: 'discard' },
    { key: 'n', label: 'keep' },
  ],
  condition: [
    { key: '↑↓', label: 'field' },
    { key: '←→', label: 'change' },
    { key: 'ctrl+n', label: 'add' },
    { key: 'ctrl+r', label: 'remove' },
    { key: 'enter', label: 'apply' },
    { key: 'esc', label: 'cancel' },
  ],
  'confirm-delete': [
    { key: 'y', label: 'delete' },
    { key: 'n', label: 'keep' },
  ],
};
