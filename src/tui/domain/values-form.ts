import type { TextEdit } from './intent.ts';
import type { FieldSpec, RowsOf, ValuesForm } from './values-form-types.ts';
import { applyEdit } from './text-input.ts';

/** A form on its first row. */
export function startForm(values: ValuesForm['values']): ValuesForm {
  return { values, focus: 0, caret: 0 };
}

function focusedRow(form: ValuesForm, rowsOf: RowsOf): FieldSpec | undefined {
  const rows = rowsOf(form.values);
  return rows[Math.min(form.focus, rows.length - 1)];
}

/** Whether the focused row takes typed text. */
export function isTyping(form: ValuesForm, rowsOf: RowsOf): boolean {
  return focusedRow(form, rowsOf)?.kind !== 'choice';
}

export function valueOf(form: ValuesForm, id: string): string {
  return form.values[id] ?? '';
}

function withValue(form: ValuesForm, id: string, value: string): ValuesForm {
  return { ...form, values: { ...form.values, [id]: value } };
}

/** Sets one value and leaves the focus alone. */
export function setValue(
  form: ValuesForm,
  id: string,
  value: string,
): ValuesForm {
  return withValue(form, id, value);
}

/** Focus on the row `delta` away, wrapping, with the caret at its end. */
export function moveFocus(
  form: ValuesForm,
  rowsOf: RowsOf,
  delta: number,
): ValuesForm {
  const rows = rowsOf(form.values);
  const current = Math.min(form.focus, rows.length - 1);
  const focus = (current + delta + rows.length) % rows.length;
  const id = rows[focus]?.id ?? '';
  return { ...form, focus, caret: valueOf(form, id).length };
}

/** Focus on the row with this id, when the form shows it. */
export function focusOn(
  form: ValuesForm,
  rowsOf: RowsOf,
  id: string,
): ValuesForm {
  const at = rowsOf(form.values).findIndex((row) => row.id === id);
  return at < 0 ? form : moveFocus({ ...form, focus: at }, rowsOf, 0);
}

/** The next option of the focused choice; the first when none is set. */
export function cycleChoice(
  form: ValuesForm,
  rowsOf: RowsOf,
  delta: number,
): ValuesForm {
  const row = focusedRow(form, rowsOf);
  const options = row?.options ?? [];
  if (row?.kind !== 'choice' || options.length === 0) return form;
  const at = options.indexOf(valueOf(form, row.id));
  const next = at < 0 ? 0 : (at + delta + options.length) % options.length;
  return withValue(form, row.id, options[next] ?? '');
}

/** One edit of the focused text row. */
export function typeInto(
  form: ValuesForm,
  rowsOf: RowsOf,
  edit: TextEdit,
): ValuesForm {
  const row = focusedRow(form, rowsOf);
  if (row === undefined || row.kind === 'choice') return form;
  const field = applyEdit(
    { value: valueOf(form, row.id), cursor: form.caret },
    edit,
  );
  return { ...withValue(form, row.id, field.value), caret: field.cursor };
}
