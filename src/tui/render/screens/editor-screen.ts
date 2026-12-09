import { flattenSteps } from '../../../shared/domain/recording-event.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type {
  EditorField,
  EditorMode,
  EditorScreen,
} from '../../domain/app-state.ts';
import {
  formRows,
  type ConditionForm,
  type FormField,
  type FormRow,
} from '../../domain/condition-form.ts';
import { stepAt } from '../../domain/edit-steps.ts';
import { isSensitiveAt, isTypingCondition } from '../../domain/editor-edits.ts';
import { visibleRange } from '../../domain/list-window.ts';
import { isDirty } from '../../domain/reduce-editor.ts';
import {
  navigationEffects,
  type NavigationEffect,
} from '../../domain/step-navigation.ts';
import { renderField } from '../field-view.ts';
import {
  REQUIRED,
  cuttableBlock,
  fitBody,
  type BodyBlock,
} from '../fit-body.ts';
import { formatDuration, pluralize } from '../format.ts';
import { cellWidth, clip, spread } from '../layout.ts';
import { rule, type RenderContext, type ScreenView } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import {
  planStepColumns,
  stepDetail,
  stepRow,
  stepRows,
  type StepMarker,
} from './editor-rows.ts';
import { wrappedErrorLines } from './wrapped-error.ts';

/**
 * The selected step and the status of the open mode are required; the rest
 * gives way from the lowest rank: other steps, the rule, the detail line and
 * last the summary.
 */
const ROWS_RANK = 1;
const RULE_RANK = 2;
const DETAIL_RANK = 3;
const SUMMARY_RANK = 4;
/** The open form outlasts everything but its focused row, which never goes. */
const FORM_RANK = 5;
const NO_STEPS_LEFT = 'No steps left: press u to undo or esc to leave.';
const NO_STEPS = 'No steps: press esc to leave.';
const DISCARD_QUESTION = 'Discard unsaved changes? [y/N]';
const PASSWORD_LABEL = 'Password: ';
const FIELD_LABELS: Readonly<Record<EditorField, string>> = {
  text: 'Text: ',
  url: 'URL: ',
  pause: 'Pause (s): ',
};
const FORM_LABELS: Readonly<Record<FormField, string>> = {
  window: 'Window (s)',
  join: 'Join',
  check: 'Check',
  negate: 'Negate',
  target: 'Target',
  state: 'State',
  source: 'Read',
  attribute: 'Attribute',
  operator: 'Operator',
  value: 'Value',
  case: 'Case',
  formats: 'Formats',
};
const JOIN_TEXTS = { all: 'all of these', any: 'any of these' } as const;
const SELECT: KeyHint = { key: '↑↓', label: 'select' };
const UNWRAP: KeyHint = { key: 'x', label: 'unwrap' };
const OTHER: KeyHint = { key: 'o', label: 'other' };
const BROWSE_HINTS: readonly KeyHint[] = [
  SELECT,
  { key: 'e', label: 'edit' },
  { key: 'p', label: 'pause' },
  { key: 'm', label: 'move' },
  { key: 'i', label: 'if' },
  { key: 'd', label: 'del' },
  { key: 'u', label: 'undo' },
  { key: 's', label: 'save' },
  { key: 'esc', label: 'back' },
];
const WRAP_AT = BROWSE_HINTS.findIndex((hint) => hint.key === 'i') + 1;
type ModeKind = Exclude<EditorMode['kind'], 'browse'>;
const HINTS: Readonly<Record<ModeKind, readonly KeyHint[]>> = {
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

interface EditorView {
  readonly screen: EditorScreen;
  readonly context: RenderContext;
  readonly effects: readonly NavigationEffect[];
}

function required(line: string): BodyBlock {
  return { lines: [line], rank: REQUIRED };
}

function summaryLine({ screen, context }: EditorView): string {
  const { durationMs } = screen.draft;
  const count = flattenSteps(screen.draft.events).length;
  const { style } = context;
  const parts = [pluralize(count, 'step'), formatDuration(durationMs)];
  if (isDirty(screen)) parts.push(style.warning('unsaved changes'));
  const position =
    count === 0 ? '' : `${String(screen.cursor.selected + 1)}/${String(count)}`;
  return spread(parts.join(' · '), style.muted(position), context.width);
}

function markerOf(screen: EditorScreen, index: number): StepMarker {
  if (index !== screen.cursor.selected) return 'none';
  return screen.mode.kind === 'move' ? 'grabbed' : 'selected';
}

function stepBlocks(view: EditorView, rows: number): BodyBlock[] {
  const { screen, context, effects } = view;
  const { events } = screen.draft;
  const count = flattenSteps(events).length;
  if (count === 0) {
    const text = screen.history.length > 0 ? NO_STEPS_LEFT : NO_STEPS;
    return [required(context.style.muted(text))];
  }
  const plan = planStepColumns(context.width, count);
  const range = visibleRange(screen.cursor, { count, rows });
  return Array.from({ length: range.end - range.start }, (_, offset) => {
    const index = range.start + offset;
    const marker = markerOf(screen, index);
    const line = stepRow({ events, effects, index, marker, plan, context });
    return { lines: [line], rank: marker === 'none' ? ROWS_RANK : REQUIRED };
  });
}

function detailBlocks({ screen, context, effects }: EditorView): BodyBlock[] {
  const { events } = screen.draft;
  const detail = stepDetail(events, effects, screen.cursor.selected);
  if (detail === '') return [];
  const line = context.style.muted(clip(detail, context.width));
  return [{ lines: [line], rank: DETAIL_RANK }];
}

/** A password is typed anew behind a mask; anything else is shown safely. */
function fieldRow(view: EditorView): string {
  const { screen, context } = view;
  if (screen.mode.kind !== 'edit') return '';
  const { field, input } = screen.mode;
  const isMasked =
    field === 'text' && isSensitiveAt(screen.draft, screen.cursor.selected);
  const label = isMasked ? PASSWORD_LABEL : FIELD_LABELS[field];
  const shown = isMasked ? input : { ...input, value: sanitize(input.value) };
  const value = renderField(
    {
      field: shown,
      width: Math.max(1, context.width - cellWidth(label)),
      isFocused: true,
      placeholder: '',
      isMasked,
    },
    context.style,
  );
  return clip(`${context.style.bold(label)}${value}`, context.width);
}

function messageBlocks({ screen, context }: EditorView): BodyBlock[] {
  if (screen.error !== null) {
    const lines = wrappedErrorLines(screen.error, 0, context);
    return [cuttableBlock(lines, context.width)];
  }
  if (screen.notice === null) return [];
  const notice = context.style.success(sanitize(screen.notice));
  return [required(clip(notice, context.width))];
}

function moveHelp({ screen, context }: EditorView): string {
  const step = String(screen.cursor.selected + 1);
  const help = `Moving step ${step}: ↑↓ to move it, enter to drop it.`;
  return context.style.accent(clip(help, context.width));
}

function formValue(form: ConditionForm, row: FormRow): string {
  if (row.field === 'window') return form.window;
  if (row.field === 'join') return JOIN_TEXTS[form.join];
  const clause = form.clauses[row.clause ?? 0];
  if (row.field !== 'target') return clause?.[row.field] ?? '';
  return form.targets[Number(clause?.target)]?.description ?? 'none';
}

function focusedValue(form: ConditionForm, row: FormRow, view: EditorView) {
  const { style, width } = view.context;
  const value = sanitize(formValue(form, row));
  if (!isTypingCondition(form)) return `‹ ${value} ›`;
  const field = { value, cursor: form.caret };
  const spec = { field, width, isFocused: true, placeholder: '' };
  return renderField(spec, style);
}

/** One line per field; a field of a group of checks names its check. */
function formBlocks(form: ConditionForm, view: EditorView): BodyBlock[] {
  const { style, width } = view.context;
  const rows = formRows(form);
  const isGroup = form.clauses.length > 1;
  return rows.map((row, at) => {
    const isFocused = at === form.focus;
    const number =
      isGroup && row.clause !== null ? `${String(row.clause + 1)}. ` : '';
    const label = `${number}${FORM_LABELS[row.field]}: `;
    const marker = isFocused ? style.accent('❯') : ' ';
    const value = isFocused
      ? focusedValue(form, row, view)
      : sanitize(formValue(form, row));
    const line = `${marker} ${style.bold(label)}${value}`;
    return {
      lines: [clip(line, width)],
      rank: isFocused ? REQUIRED : FORM_RANK,
    };
  });
}

function deleteQuestion({ screen, context }: EditorView, count: number) {
  const { style } = context;
  const step = String(screen.cursor.selected + 1);
  const inside = pluralize(count, 'step');
  const question = `Delete step ${step} and the ${inside} inside it? [y/N]`;
  return required(clip(style.warning(style.bold(question)), context.width));
}

function statusBlocks(view: EditorView): BodyBlock[] {
  const { style } = view.context;
  const { mode } = view.screen;
  switch (mode.kind) {
    case 'browse':
      return messageBlocks(view);
    case 'move':
      return [required(moveHelp(view)), ...messageBlocks(view)];
    case 'edit':
      return [required(fieldRow(view)), ...messageBlocks(view)];
    case 'confirm-discard':
      return [required(style.warning(style.bold(DISCARD_QUESTION)))];
    case 'condition':
      return [...formBlocks(mode.form, view), ...messageBlocks(view)];
    case 'confirm-delete':
      return [deleteQuestion(view, mode.count)];
  }
}

/** Unwrap shows on an `if`, the other branch inside one; then the arrows go. */
function browseHints({ draft, cursor }: EditorScreen): readonly KeyHint[] {
  const step = stepAt(draft.events, cursor.selected);
  const depth = stepRows(draft.events)[cursor.selected]?.depth ?? 0;
  const extras = [
    ...(step?.kind === 'if' ? [UNWRAP] : []),
    ...(depth > 0 ? [OTHER] : []),
  ];
  const hints = [
    ...BROWSE_HINTS.slice(0, WRAP_AT),
    ...extras,
    ...BROWSE_HINTS.slice(WRAP_AT),
  ];
  return extras.length > 1 ? hints.filter((hint) => hint !== SELECT) : hints;
}

/**
 * The blocks with as many step rows as the frame has left once the rest is
 * fitted, so the window always holds the selected step.
 */
function editorBlocks(view: EditorView): BodyBlock[] {
  const { context } = view;
  const assemble = (rows: number): BodyBlock[] => [
    { lines: [summaryLine(view)], rank: SUMMARY_RANK },
    { lines: [rule(context)], rank: RULE_RANK },
    ...stepBlocks(view, rows),
    ...detailBlocks(view),
    ...statusBlocks(view),
  ];
  const used = fitBody(assemble(1), context.height).length;
  return assemble(1 + Math.max(0, context.height - used));
}

export function renderEditorScreen(
  screen: EditorScreen,
  context: RenderContext,
): ScreenView {
  const effects = navigationEffects(flattenSteps(screen.draft.events));
  return {
    title: `Edit · ${sanitize(screen.opened.recording.name)}`,
    body: fitBody(editorBlocks({ screen, context, effects }), context.height),
    hints:
      screen.mode.kind === 'browse'
        ? browseHints(screen)
        : HINTS[screen.mode.kind],
  };
}
