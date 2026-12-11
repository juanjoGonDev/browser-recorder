import {
  DEFAULT_WINDOW_MS,
  MAX_GROUP_SIZE,
  type Condition,
  type Predicate,
} from '../../shared/domain/condition.ts';
import type { Target } from '../../shared/domain/locator.ts';
import {
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import type { EditorField, EditorScreen } from './app-state.ts';
import { cycleClause, newClause } from './condition-clauses.ts';
import {
  conditionForm,
  formRows,
  isSameTarget,
  type ConditionForm,
  type FormRow,
} from './condition-form.ts';
import { booleanNames } from './edit-inputs.ts';
import {
  pauseBefore,
  replaceStep,
  setFillText,
  setPause,
  setStepUrl,
  stepAt,
  type StepDraft,
} from './edit-steps.ts';
import {
  buildCondition,
  checkFillText,
  checkStepUrl,
  formatSeconds,
  parsePause,
  type Checked,
} from './editor-input.ts';
import type { ConditionAction, TextEdit } from './intent.ts';
import { appliedValues } from './reduce-editor-forms.ts';
import { applyEdit, emptyField } from './text-input.ts';

type IfStep = Extract<RecordingEvent, { kind: 'if' }>;

const NESTED_CONDITION =
  'This condition nests groups deeper than the form edits or uses an input; change it in the file.';
const ANY_URL: Predicate = {
  kind: 'url',
  operator: 'contains',
  value: { kind: 'literal', text: '/' },
  isCaseSensitive: true,
};

/** What `e` edits on a step: its typed text or its URL, when it has one. */
function valueField(
  event: RecordingEvent,
): { readonly field: EditorField; readonly value: string } | null {
  if (event.kind === 'wait-for-url') return { field: 'url', value: event.url };
  if (event.kind === 'goto') {
    return typeof event.url === 'string'
      ? { field: 'url', value: event.url }
      : null;
  }
  if (event.kind !== 'fill' || typeof event.value !== 'string') return null;
  // A password is never shown, not even to be edited: it is typed anew.
  return { field: 'text', value: event.isSensitive ? '' : event.value };
}

function targetsIn(predicate: Predicate): readonly Target[] {
  if ('target' in predicate) return [predicate.target];
  if (predicate.kind === 'not') return targetsIn(predicate.predicate);
  return 'predicates' in predicate
    ? predicate.predicates.flatMap(targetsIn)
    : [];
}

function unique(targets: readonly Target[]): readonly Target[] {
  return targets.filter(
    (target, at) =>
      targets.findIndex((each) => isSameTarget(each, target)) === at,
  );
}

/** The targets of the steps on a tab, the first step's own first. */
function pageTargets(
  pageId: string,
  steps: readonly RecordingEvent[],
): readonly Target[] {
  return steps.flatMap((step) =>
    step.pageId === pageId && 'target' in step && step.target !== null
      ? [step.target]
      : [],
  );
}

/** What the condition of `host` can look at: its own targets, then its tab's. */
function conditionTargets(host: IfStep, events: StepDraft['events']) {
  const own = targetsIn(host.condition.predicate);
  return unique([...own, ...pageTargets(host.pageId, flattenSteps(events))]);
}

/** A new `if` waits for the wrapped step's target, or any page, to show. */
export function defaultCondition(
  event: RecordingEvent,
  events: StepDraft['events'],
): Condition {
  const steps = [event, ...flattenSteps(events)];
  const [target] = pageTargets(event.pageId, steps);
  const predicate: Predicate =
    target === undefined
      ? ANY_URL
      : { kind: 'element', target, state: 'visible' };
  return { predicate, windowMs: DEFAULT_WINDOW_MS };
}

function openCondition(screen: EditorScreen, host: IfStep): EditorScreen {
  const targets = conditionTargets(host, screen.draft.events);
  const inputs = booleanNames(screen.draft);
  const form = conditionForm(host.condition, { targets, inputs });
  if (form === null)
    return { ...screen, error: NESTED_CONDITION, notice: null };
  return {
    ...screen,
    mode: { kind: 'condition', form },
    error: null,
    notice: null,
  };
}

// ponytail: JSON equality; a parser key order unlike the builder costs one extra undo step
function isSameCondition(first: Condition, second: Condition): boolean {
  return JSON.stringify(first) === JSON.stringify(second);
}

const PAUSE_HINT = 'press p to change its pause.';

// A value bound to an input or a template is not text to retype: flattening
// it here would drop the binding.
function noValueMessage(event: RecordingEvent): string {
  const bound =
    event.kind === 'fill'
      ? event.value
      : event.kind === 'goto'
        ? event.url
        : '';
  if (typeof bound === 'string') {
    return `A ${event.kind} has no text or URL to edit; ${PAUSE_HINT}`;
  }
  const what = event.kind === 'fill' ? 'text' : 'URL';
  const source = bound.kind === 'input' ? 'an input' : 'a template';
  return `This ${what} comes from ${source}; ${PAUSE_HINT}`;
}

function opened(
  screen: EditorScreen,
  field: EditorField,
  value: string,
): EditorScreen {
  return {
    ...screen,
    mode: { kind: 'edit', field, input: emptyField(value) },
    error: null,
    notice: null,
  };
}

/** Opens the field `target` names on the selected step, prefilled. */
export function beginEdit(
  screen: EditorScreen,
  target: 'value' | 'pause',
): EditorScreen {
  const index = screen.cursor.selected;
  const event = stepAt(screen.draft.events, index);
  if (screen.mode.kind !== 'browse' || event === undefined) return screen;
  if (event.kind === 'if' && target === 'value') {
    return openCondition(screen, event);
  }
  if (target === 'pause') {
    const pause = pauseBefore(screen.draft.events, index);
    return opened(screen, 'pause', formatSeconds(pause));
  }
  const value = valueField(event);
  if (value === null) {
    return { ...screen, error: noValueMessage(event), notice: null };
  }
  return opened(screen, value.field, value.value);
}

function mapChecked<T>(
  checked: Checked<T>,
  apply: (value: T) => StepDraft,
): Checked<StepDraft> {
  return checked.isValid
    ? { isValid: true, value: apply(checked.value) }
    : checked;
}

/** True when the selected step is a fill whose value is a secret. */
export function isSensitiveAt(draft: StepDraft, index: number): boolean {
  const event = stepAt(draft.events, index);
  return event?.kind === 'fill' && event.isSensitive;
}

/**
 * The draft with the open field applied, the reason it is refused, or `null`
 * when no field is open. The same draft comes back for an unchanged value.
 */
export function editedDraft(screen: EditorScreen): Checked<StepDraft> | null {
  const { mode, draft } = screen;
  const index = screen.cursor.selected;
  if (mode.kind === 'condition') {
    const host = stepAt(draft.events, index);
    if (host?.kind !== 'if') return null;
    return mapChecked(buildCondition(mode.form), (condition) =>
      isSameCondition(condition, host.condition)
        ? draft
        : replaceStep(draft, index, { ...host, condition }),
    );
  }
  if (mode.kind === 'input-form' || mode.kind === 'bind-form') {
    return appliedValues(screen);
  }
  if (mode.kind !== 'edit') return null;
  const text = mode.input.value;
  switch (mode.field) {
    case 'pause':
      return mapChecked(parsePause(text), (ms) => setPause(draft, index, ms));
    case 'url':
      return mapChecked(checkStepUrl(text), (url) =>
        setStepUrl(draft, index, url),
      );
    case 'text':
      return mapChecked(
        checkFillText(text, isSensitiveAt(draft, index)),
        (value) => setFillText(draft, index, value),
      );
  }
}

function rowValue(form: ConditionForm, row: FormRow): string {
  if (row.field === 'window') return form.window;
  if (row.field === 'join') return form.join;
  return form.clauses[row.clause ?? 0]?.[row.field] ?? '';
}

/** Whether the focused row of the form takes typed text. */
export function isTypingCondition(form: ConditionForm): boolean {
  const field = formRows(form)[form.focus]?.field;
  return field === 'window' || field === 'attribute' || field === 'value';
}

function withValue(form: ConditionForm, row: FormRow, value: string) {
  if (row.field === 'window') return { ...form, window: value };
  if (row.field === 'join')
    return { ...form, join: value === 'any' ? 'any' : 'all' } as const;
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

function cycleFocused(form: ConditionForm, delta: number): ConditionForm {
  const row = formRows(form)[form.focus];
  if (row === undefined || isTypingCondition(form)) return form;
  if (row.field === 'join') {
    return withValue(form, row, form.join === 'all' ? 'any' : 'all');
  }
  const clause = form.clauses[row.clause ?? 0];
  if (clause === undefined || row.field === 'window') return form;
  const cycled = cycleClause(
    clause,
    { field: row.field, delta },
    { targetCount: form.targets.length, booleans: form.inputs },
  );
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
