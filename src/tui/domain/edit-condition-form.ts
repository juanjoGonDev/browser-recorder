import { MAX_GROUP_SIZE } from '../../shared/domain/condition.ts';
import type { EditorScreen } from './app-state.ts';
import {
  cycleClause,
  newClause,
  type ClauseField,
} from './condition-clauses.ts';
import {
  formRows,
  type ConditionForm,
  type FormField,
  type FormRow,
} from './condition-form.ts';
import type { ConditionAction, TextEdit } from './intent.ts';
import { applyEdit } from './text-input.ts';

type HeaderField = 'window' | 'join' | 'iterations' | 'exhausted';

function isClauseField(field: FormField): field is ClauseField {
  return !['window', 'join', 'iterations', 'exhausted'].includes(field);
}

function headerValue(form: ConditionForm, field: HeaderField): string {
  const header = {
    window: form.window,
    join: form.join,
    iterations: form.repeat?.iterations ?? '',
    exhausted: form.repeat?.exhausted ?? 'fail',
  };
  return header[field];
}

export function rowValue(form: ConditionForm, row: FormRow): string {
  if (!isClauseField(row.field)) return headerValue(form, row.field);
  return form.clauses[row.clause ?? 0]?.[row.field] ?? '';
}

const TYPED_FIELDS: readonly FormField[] = [
  'window',
  'iterations',
  'attribute',
  'value',
];

/** Whether the focused row of the form takes typed text. */
export function isTypingCondition(form: ConditionForm): boolean {
  const field = formRows(form)[form.focus]?.field;
  return field !== undefined && TYPED_FIELDS.includes(field);
}

function withHeader(
  form: ConditionForm,
  field: HeaderField,
  value: string,
): ConditionForm {
  const { repeat } = form;
  if (field === 'window') return { ...form, window: value };
  if (field === 'join')
    return { ...form, join: value === 'any' ? 'any' : 'all' };
  if (repeat === null) return form;
  return field === 'iterations'
    ? { ...form, repeat: { ...repeat, iterations: value } }
    : {
        ...form,
        repeat: {
          ...repeat,
          exhausted: value === 'continue' ? 'continue' : 'fail',
        },
      };
}

function withValue(
  form: ConditionForm,
  row: FormRow,
  value: string,
): ConditionForm {
  if (!isClauseField(row.field)) return withHeader(form, row.field, value);
  const clauses = form.clauses.map((clause, at) =>
    at === row.clause ? { ...clause, [row.field]: value } : clause,
  );
  return { ...form, clauses };
}

/** Focus on the row at `focus`, with the caret after its text. */
function focusOn(form: ConditionForm, focus: number): ConditionForm {
  const rows = formRows(form);
  const at = ((focus % rows.length) + rows.length) % rows.length;
  const row = rows[at];
  const caret = row === undefined ? 0 : rowValue(form, row).length;
  return { ...form, focus: at, caret };
}

const FLIPS: Readonly<Partial<Record<FormField, readonly [string, string]>>> = {
  join: ['all', 'any'],
  exhausted: ['fail', 'continue'],
};

function cycleFocused(form: ConditionForm, delta: number): ConditionForm {
  const row = formRows(form)[form.focus];
  if (row === undefined || isTypingCondition(form)) return form;
  const flip = FLIPS[row.field];
  if (flip !== undefined) {
    const [first, second] = flip;
    return withValue(form, row, rowValue(form, row) === first ? second : first);
  }
  const clause = form.clauses[row.clause ?? 0];
  if (clause === undefined || !isClauseField(row.field)) return form;
  const scope = { targetCount: form.targets.length, booleans: form.inputs };
  const cycled = cycleClause(clause, { field: row.field, delta }, scope);
  const clauses = form.clauses.map((each, at) =>
    at === row.clause ? cycled : each,
  );
  return { ...form, clauses };
}

function addClause(form: ConditionForm): ConditionForm {
  if (form.clauses.length >= MAX_GROUP_SIZE) return form;
  const added = {
    ...form,
    clauses: [...form.clauses, newClause(form.targets.length)],
  };
  const first = formRows(added).findIndex(
    (row) => row.clause === form.clauses.length,
  );
  return focusOn(added, first);
}

/** Removes the focused clause, or the last one when no clause is focused. */
function removeClause(form: ConditionForm): ConditionForm {
  if (form.clauses.length <= 1) return form;
  const last = form.clauses.length - 1;
  const at = formRows(form)[form.focus]?.clause ?? last;
  const clauses = form.clauses.filter((_, index) => index !== at);
  const rows = formRows({ ...form, clauses });
  return focusOn({ ...form, clauses }, Math.min(form.focus, rows.length - 1));
}

const CONDITION_ACTIONS: Readonly<
  Record<ConditionAction, (form: ConditionForm) => ConditionForm>
> = {
  previous: (form) => focusOn(form, form.focus - 1),
  next: (form) => focusOn(form, form.focus + 1),
  'cycle-back': (form) => cycleFocused(form, -1),
  'cycle-forward': (form) => cycleFocused(form, 1),
  add: addClause,
  remove: removeClause,
};

/** One key on the open condition form. */
export function editCondition(
  screen: EditorScreen,
  action: ConditionAction,
): EditorScreen {
  const { mode } = screen;
  if (mode.kind !== 'condition') return screen;
  const form = CONDITION_ACTIONS[action](mode.form);
  return { ...screen, mode: { kind: 'condition', form }, error: null };
}

/** Typing into the focused field of the condition form. */
export function editConditionText(
  form: ConditionForm,
  edit: TextEdit,
): ConditionForm {
  const row = formRows(form)[form.focus];
  if (row === undefined || !isTypingCondition(form)) return form;
  const field = applyEdit(
    { value: rowValue(form, row), cursor: form.caret },
    edit,
  );
  return { ...withValue(form, row, field.value), caret: field.cursor };
}
