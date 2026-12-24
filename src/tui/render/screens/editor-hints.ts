import type { EditorMode, EditorScreen } from '../../domain/app-state.ts';
import { stepAt } from '../../domain/edit-steps.ts';
import type { RecordingEvent } from '../../../shared/domain/recording-event.ts';
import { cellWidth } from '../layout.ts';
import type { KeyHint } from '../status-bar.ts';
import { stepRows } from './editor-rows.ts';

const RESULT: KeyHint = { key: 'r', label: 'result' };
const TRY: KeyHint = { key: 'v', label: 'preview' };
const RESULT_KINDS: ReadonlySet<string> = new Set(['assert', 'extract']);
/** The key hints of the editor: browsing, and one set per other mode. */
export const SELECT: KeyHint = { key: '↑↓', label: 'select' };
const PAUSE: KeyHint = { key: 'p', label: 'pause' };
const UNWRAP: KeyHint = { key: 'x', label: 'unwrap' };
const OTHER: KeyHint = { key: 'o', label: 'other' };
const UNDO: KeyHint = { key: 'u', label: 'undo' };
const INPUTS: KeyHint = { key: 'n', label: 'inputs' };
const BIND: KeyHint = { key: 'b', label: 'bind' };
const FIRST: KeyHint = { key: 'f', label: 'first' };
const REPEAT: KeyHint = { key: 'l', label: 'repeat' };
const GAP = 1;
/** The status bar's leading space. */
const LEAD = 1;
/** What gives way first when the hints are wider than the bar. */
const DROP_ORDER: readonly KeyHint[] = [
  RESULT,
  SELECT,
  PAUSE,
  INPUTS,
  BIND,
  FIRST,
  OTHER,
  UNWRAP,
];

type ModeKind = Exclude<EditorMode['kind'], 'browse'>;

const FORM_HINTS: readonly KeyHint[] = [
  { key: '↑↓', label: 'field' },
  { key: '←→', label: 'change' },
  { key: 'enter', label: 'apply' },
  { key: 'esc', label: 'cancel' },
];

export const HINTS: Readonly<Record<ModeKind, readonly KeyHint[]>> = {
  'insert-step': [
    { key: 'enter', label: 'insert' },
    { key: 'esc', label: 'cancel' },
  ],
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
  inputs: [
    SELECT,
    { key: 'a', label: 'add' },
    { key: 'e', label: 'edit' },
    { key: 'd', label: 'del' },
    { key: 'esc', label: 'back' },
  ],
  'input-form': FORM_HINTS,
  'bind-form': FORM_HINTS,
  'pick-form': FORM_HINTS,
  'result-form': FORM_HINTS,
  'dialog-answer': [
    { key: 'a', label: 'accept' },
    { key: 'd', label: 'dismiss' },
    { key: 'esc', label: 'cancel save' },
  ],
};

const PROMPT_ANSWER_HINTS: readonly KeyHint[] = [
  { key: 'enter', label: 'accept' },
  { key: 'ctrl+d', label: 'dismiss' },
  { key: 'esc', label: 'cancel save' },
];

export function modeHints(
  mode: Exclude<EditorMode, { kind: 'browse' }>,
): readonly KeyHint[] {
  const isPrompt =
    mode.kind === 'dialog-answer' && mode.dialogType === 'prompt';
  return isPrompt ? PROMPT_ANSWER_HINTS : HINTS[mode.kind];
}

function widthOf(hints: readonly KeyHint[]): number {
  const words = hints.map((hint) => cellWidth(`${hint.key} ${hint.label}`));
  const sum = words.reduce((total, word) => total + word, 0);
  return LEAD + sum + GAP * Math.max(0, hints.length - 1);
}

/** Drops the least needed hints, in `DROP_ORDER`, until the bar fits. */
function fitHints(hints: readonly KeyHint[], columns: number): KeyHint[] {
  const kept = [...hints];
  for (const hint of DROP_ORDER) {
    if (widthOf(kept) <= columns) break;
    const at = kept.indexOf(hint);
    if (at >= 0) kept.splice(at, 1);
  }
  return kept;
}

const BIND_KINDS: ReadonlySet<string> = new Set(['fill', 'goto']);
const PICK_KINDS: ReadonlySet<string> = new Set(['fill', 'click']);
const HOST_KINDS: ReadonlySet<string> = new Set(['if', 'repeat']);

function whenKind(
  kinds: ReadonlySet<string>,
  kind: string | undefined,
  hint: KeyHint,
): KeyHint[] {
  return kind !== undefined && kinds.has(kind) ? [hint] : [];
}

/** The keys that apply to the selected step alone. */
function stepHints(step: RecordingEvent | undefined, depth: number) {
  const kind = step?.kind;
  return {
    bind: whenKind(BIND_KINDS, kind, BIND),
    pick: whenKind(PICK_KINDS, kind, FIRST),
    unwrap: whenKind(HOST_KINDS, kind, UNWRAP),
    preview: whenKind(RESULT_KINDS, kind, TRY),
    other: depth > 0 ? [OTHER] : [],
  };
}

/**
 * The keys that apply to the selected step. Unwrap shows on an `if`, the other
 * branch inside one; the rest of the bar gives way when it is too wide.
 */
export function browseHints(
  { draft, cursor, history }: EditorScreen,
  columns: number,
): readonly KeyHint[] {
  const step = stepAt(draft.events, cursor.selected);
  const depth = stepRows(draft.events)[cursor.selected]?.depth ?? 0;
  const own = stepHints(step, depth);
  const hints: KeyHint[] = [
    SELECT,
    { key: 'a', label: 'add' },
    { key: 'e', label: 'edit' },
    PAUSE,
    { key: 'm', label: 'move' },
    ...own.bind,
    ...own.pick,
    { key: 'i', label: 'if' },
    REPEAT,
    RESULT,
    ...own.preview,
    ...own.unwrap,
    ...own.other,
    INPUTS,
    { key: 'd', label: 'del' },
    ...(history.length === 0 ? [] : [UNDO]),
    { key: 's', label: 'save' },
    { key: 'esc', label: 'back' },
  ];
  return fitHints(hints, columns);
}
