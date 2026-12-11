import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { EditorScreen } from '../../domain/app-state.ts';
import {
  formRows,
  type ConditionForm,
  type FormField,
  type FormRow,
} from '../../domain/condition-form.ts';
import { inputSummary } from '../../domain/describe-input.ts';
import { isTypingCondition } from '../../domain/editor-edits.ts';
import { valuesRows } from '../../domain/reduce-editor-forms.ts';
import type { NavigationEffect } from '../../domain/step-navigation.ts';
import { renderField } from '../field-view.ts';
import { REQUIRED, cuttableBlock, type BodyBlock } from '../fit-body.ts';
import { cellWidth, clip } from '../layout.ts';
import type { RenderContext } from '../screen-view.ts';
import { valuesFormBlocks } from '../values-form-lines.ts';
import { wrappedErrorLines } from './wrapped-error.ts';

/** The open form outlasts everything but its focused row, which never goes. */
const FORM_RANK = 5;
const FORM_LABELS: Readonly<Record<FormField, string>> = {
  window: 'Window (s)',
  join: 'Join',
  check: 'Check',
  negate: 'Negate',
  target: 'Target',
  input: 'Input',
  where: 'Candidate',
  limit: 'Limit',
  state: 'State',
  source: 'Read',
  attribute: 'Attribute',
  operator: 'Operator',
  value: 'Value',
  case: 'Case',
  formats: 'Formats',
};
const JOIN_TEXTS = { all: 'all of these', any: 'any of these' } as const;
const NO_INPUTS = 'No inputs: press a to add one.';

export interface EditorView {
  readonly screen: EditorScreen;
  readonly context: RenderContext;
  readonly effects: readonly NavigationEffect[];
}

export function required(line: string): BodyBlock {
  return { lines: [line], rank: REQUIRED };
}

export function messageBlocks({ screen, context }: EditorView): BodyBlock[] {
  if (screen.error !== null) {
    const lines = wrappedErrorLines(screen.error, 0, context);
    return [cuttableBlock(lines, context.width)];
  }
  if (screen.notice === null) return [];
  const notice = context.style.success(sanitize(screen.notice));
  return [required(clip(notice, context.width))];
}

function formValue(form: ConditionForm, row: FormRow): string {
  if (row.field === 'window') return form.window;
  if (row.field === 'join') return JOIN_TEXTS[form.join];
  const clause = form.clauses[row.clause ?? 0];
  if (row.field !== 'target') return clause?.[row.field] ?? '';
  return form.targets[Number(clause?.target)]?.description ?? 'none';
}

/** What the marker and the label take of a row before its value starts. */
const MARKER_WIDTH = 2;

function focusedValue(
  form: ConditionForm,
  row: FormRow,
  view: { readonly context: RenderContext; readonly prefixWidth: number },
) {
  const { style } = view.context;
  const width = Math.max(1, view.context.width - view.prefixWidth);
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
      ? focusedValue(form, row, {
          context: view.context,
          prefixWidth: MARKER_WIDTH + cellWidth(label),
        })
      : sanitize(formValue(form, row));
    const line = `${marker} ${style.bold(label)}${value}`;
    return {
      lines: [clip(line, width)],
      rank: isFocused ? REQUIRED : FORM_RANK,
    };
  });
}

/** The recording's inputs, one per line, the selected one marked. */
function panelBlocks(cursor: number, view: EditorView): BodyBlock[] {
  const { style, width } = view.context;
  const { inputs } = view.screen.draft;
  if (inputs.length === 0) return [required(style.muted(NO_INPUTS))];
  return inputs.map((input, at) => {
    const isSelected = at === cursor;
    const marker = isSelected ? style.accent('❯') : ' ';
    const line = `${marker} ${sanitize(inputSummary(input))}`;
    return {
      lines: [clip(isSelected ? style.inverse(line) : line, width)],
      rank: isSelected ? REQUIRED : FORM_RANK,
    };
  });
}

/** The blocks of an open form or panel, or `null` for any other mode. */
export function formStatusBlocks(view: EditorView): BodyBlock[] | null {
  const { mode } = view.screen;
  const messages = messageBlocks(view);
  if (mode.kind === 'condition') {
    return [...formBlocks(mode.form, view), ...messages];
  }
  if (mode.kind === 'inputs')
    return [...panelBlocks(mode.cursor, view), ...messages];
  const rows = valuesRows(view.screen);
  if (
    rows === null ||
    (mode.kind !== 'input-form' && mode.kind !== 'bind-form')
  ) {
    return null;
  }
  const { context } = view;
  return [
    ...valuesFormBlocks({
      rows: rows(mode.form.values),
      form: mode.form,
      context,
    }),
    ...messages,
  ];
}
