import { sanitize } from '../../shared/domain/terminal-text.ts';
import { valueOf } from '../domain/values-form.ts';
import type {
  FieldSpec,
  RowsOf,
  ValuesForm,
} from '../domain/values-form-types.ts';
import { renderField } from './field-view.ts';
import { REQUIRED, cuttableBlock, type BodyBlock } from './fit-body.ts';
import { cellWidth, clip, padEnd } from './layout.ts';
import type { RenderContext } from './screen-view.ts';
import { wrappedErrorLines } from './screens/wrapped-error.ts';

/** An unfocused row gives way before the hint, which gives way before the focused row. */
const ROW_RANK = 5;
const HINT_RANK = 3;
/** A label never takes more than this share of the line, so values keep room. */
const LABEL_SHARE = 3;
const MARKER_WIDTH = 2;
const SEPARATOR = ': ';
const MASK = '•';

export interface FormView {
  readonly rows: readonly FieldSpec[];
  readonly form: ValuesForm;
  readonly context: RenderContext;
}

function labelWidth({ rows, context }: FormView): number {
  const widest = Math.max(...rows.map((row) => cellWidth(row.label)));
  return Math.min(widest, Math.floor(context.width / LABEL_SHARE));
}

function shownValue(row: FieldSpec, text: string): string {
  return row.kind === 'secret'
    ? Array.from(text, () => MASK).join('')
    : sanitize(text);
}

function focusedValue(view: FormView, row: FieldSpec, room: number): string {
  const text = valueOf(view.form, row.id);
  if (row.kind === 'choice') return `‹ ${sanitize(text)} ›`;
  const field = { value: text, cursor: view.form.caret };
  const spec = {
    field,
    width: room,
    isFocused: true,
    placeholder: '',
    isMasked: row.kind === 'secret',
  };
  return renderField(spec, view.context.style);
}

function rowLine(view: FormView, row: FieldSpec, at: number): BodyBlock {
  const { style, width } = view.context;
  const isFocused = at === Math.min(view.form.focus, view.rows.length - 1);
  const label = padEnd(row.label, labelWidth(view));
  const prefix = MARKER_WIDTH + cellWidth(label) + SEPARATOR.length;
  const value = isFocused
    ? focusedValue(view, row, Math.max(1, width - prefix))
    : shownValue(row, valueOf(view.form, row.id));
  const marker = isFocused ? style.accent('❯') : ' ';
  const line = `${marker} ${style.bold(label)}${SEPARATOR}${value}`;
  return {
    lines: [clip(line, width)],
    rank: isFocused ? REQUIRED : ROW_RANK,
  };
}

/** One line per row, the focused one open, and its hint under the rows. */
export function valuesFormBlocks(view: FormView): BodyBlock[] {
  const { style, width } = view.context;
  const blocks = view.rows.map((row, at) => rowLine(view, row, at));
  const focused = view.rows[Math.min(view.form.focus, view.rows.length - 1)];
  const hint = focused?.hint ?? '';
  if (hint === '') return blocks;
  const line = style.muted(clip(sanitize(hint), width));
  return [...blocks, { lines: [line], rank: HINT_RANK }];
}

/** The refusal of a form, wrapped, or nothing. */
export function formErrorBlocks(
  error: string | null,
  context: RenderContext,
): BodyBlock[] {
  if (error === null) return [];
  const wrapped = wrappedErrorLines(error, 0, context);
  return [cuttableBlock(wrapped, context.width)];
}

export function rowsFor(
  rowsOf: RowsOf,
  form: ValuesForm,
): readonly FieldSpec[] {
  return rowsOf(form.values);
}
