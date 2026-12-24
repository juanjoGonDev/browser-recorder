import { blockEndMs } from '../../shared/domain/recording-event.ts';
import type { EditorMode, EditorScreen } from './app-state.ts';
import {
  bindFormOf,
  bindRows,
  buildBinding,
  type BindableStep,
} from './bind-form.ts';
import { insertStep } from './insert-step.ts';
import { blankResultForm } from './result-form-values.ts';
import { buildResult, resultRows } from './result-form.ts';
import { addInput, deleteInput, replaceInput } from './edit-inputs.ts';
import {
  PICK_NOT_EDITABLE,
  buildPick,
  pickFormOf,
  pickRows,
  settlePick,
  type PickFirst,
} from './pick-form.ts';
import { commitDraft, type Handler } from './editor-commit.ts';
import { replaceStep, stepAt, type StepDraft } from './edit-steps.ts';
import type { Checked } from './editor-input.ts';
import {
  blankInputForm,
  buildInput,
  inputFormOf,
  inputRows,
} from './input-form.ts';
import type { ConditionAction, PanelAction, TextEdit } from './intent.ts';
import { cycleChoice, isTyping, moveFocus, typeInto } from './values-form.ts';
import type { RowsOf, ValuesForm } from './values-form-types.ts';

const NO_INPUT = 'No input is selected.';
const NO_HOST = 'Select a step to add it after.';
const NO_BINDING = 'Select a fill or a goto to bind its value.';

/** A form that holds typed values and cycles choices, not a condition. */
type ValuesMode = Extract<
  EditorMode,
  { kind: 'input-form' | 'bind-form' | 'pick-form' | 'result-form' }
>;

export function isValuesMode(mode: EditorMode): mode is ValuesMode {
  return (
    mode.kind === 'input-form' ||
    mode.kind === 'bind-form' ||
    mode.kind === 'pick-form' ||
    mode.kind === 'result-form'
  );
}

function bindable(screen: EditorScreen): BindableStep | null {
  const event = stepAt(screen.draft.events, screen.cursor.selected);
  return event?.kind === 'fill' || event?.kind === 'goto' ? event : null;
}

/** The rows of the open form, or `null` when no values form is open. */
export function valuesRows(screen: EditorScreen): RowsOf | null {
  const { mode } = screen;
  if (mode.kind === 'input-form') return inputRows;
  if (mode.kind === 'pick-form') return pickRows;
  if (mode.kind === 'result-form') return resultRows(mode.isNew);
  const step = mode.kind === 'bind-form' ? bindable(screen) : null;
  return step === null ? null : bindRows(step, screen.draft.inputs);
}

/** Whether the focused row of the open values form takes typed text. */
export function isTypingValues(screen: EditorScreen): boolean {
  const rows = valuesRows(screen);
  return (
    rows !== null &&
    isValuesMode(screen.mode) &&
    isTyping(screen.mode.form, rows)
  );
}

function withForm(screen: EditorScreen, form: ValuesForm): EditorScreen {
  const { mode } = screen;
  if (!isValuesMode(mode)) return screen;
  return { ...screen, mode: { ...mode, form }, error: null };
}

/** A pick-first form keeps its operator valid for the check it now has. */
function settled(screen: EditorScreen, form: ValuesForm): ValuesForm {
  return screen.mode.kind === 'pick-form' ? settlePick(form) : form;
}

/** One key on the open values form: move, or cycle the focused choice. */
export function valuesAction(
  screen: EditorScreen,
  action: ConditionAction,
): EditorScreen {
  const rows = valuesRows(screen);
  if (rows === null || !isValuesMode(screen.mode)) return screen;
  const { form } = screen.mode;
  const next = {
    previous: () => moveFocus(form, rows, -1),
    next: () => moveFocus(form, rows, 1),
    'cycle-back': () => settled(screen, cycleChoice(form, rows, -1)),
    'cycle-forward': () => settled(screen, cycleChoice(form, rows, 1)),
    add: () => form,
    remove: () => form,
  }[action]();
  return withForm(screen, next);
}

/** Typing into the focused row of the open values form. */
export function valuesText(screen: EditorScreen, edit: TextEdit): EditorScreen {
  const rows = valuesRows(screen);
  if (rows === null || !isValuesMode(screen.mode)) return screen;
  return withForm(screen, typeInto(screen.mode.form, rows, edit));
}

const CLEAN = { error: null, notice: null } as const;

export function openInputs(screen: EditorScreen): EditorScreen {
  if (screen.mode.kind !== 'browse') return screen;
  return { ...screen, mode: { kind: 'inputs', cursor: 0 }, ...CLEAN };
}

/** The selected input moves; the list never leaves its bounds. */
export function movePanel(screen: EditorScreen, delta: number): EditorScreen {
  const { mode } = screen;
  if (mode.kind !== 'inputs') return screen;
  const last = Math.max(0, screen.draft.inputs.length - 1);
  const cursor = Math.min(Math.max(mode.cursor + delta, 0), last);
  return { ...screen, mode: { kind: 'inputs', cursor }, error: null };
}

/** Opens the form for a new input, or for the selected one. */
export function openInputForm(
  screen: EditorScreen,
  action: Exclude<PanelAction, 'delete'>,
): EditorScreen {
  const { mode } = screen;
  if (mode.kind !== 'inputs') return screen;
  const input = screen.draft.inputs[mode.cursor];
  if (action === 'edit' && input === undefined) {
    return { ...screen, error: NO_INPUT, notice: null };
  }
  const isAdding = action === 'add';
  const form =
    isAdding || input === undefined ? blankInputForm() : inputFormOf(input);
  const index = isAdding ? null : mode.cursor;
  return { ...screen, mode: { kind: 'input-form', form, index }, ...CLEAN };
}

/** The draft without the selected input, or why it must stay. */
export function withoutSelectedInput(
  screen: EditorScreen,
): Checked<StepDraft> | null {
  const { mode } = screen;
  if (mode.kind !== 'inputs') return null;
  return screen.draft.inputs[mode.cursor] === undefined
    ? { isValid: false, message: NO_INPUT }
    : deleteInput(screen.draft, mode.cursor);
}

export function beginBind(screen: EditorScreen): EditorScreen {
  const step = bindable(screen);
  if (screen.mode.kind !== 'browse') return screen;
  if (step === null) return { ...screen, error: NO_BINDING, notice: null };
  const form = bindFormOf(step, screen.draft.inputs);
  return { ...screen, mode: { kind: 'bind-form', form }, ...CLEAN };
}

/** Where a form closes to: an input form to the panel, on its input. */
export function modeAfter(screen: EditorScreen, draft: StepDraft): EditorMode {
  const { mode } = screen;
  if (mode.kind !== 'input-form') return { kind: 'browse' };
  const last = Math.max(0, draft.inputs.length - 1);
  return { kind: 'inputs', cursor: mode.index ?? last };
}

function isSame(first: unknown, second: unknown): boolean {
  return JSON.stringify(first) === JSON.stringify(second);
}

function boundDraft(
  screen: EditorScreen,
  step: BindableStep,
  values: ValuesForm['values'],
): Checked<StepDraft> {
  const { draft } = screen;
  const built = buildBinding(step, draft.inputs, values);
  if (!built.isValid) return built;
  const field =
    step.kind === 'goto' ? { url: built.value } : { value: built.value };
  const changed = { ...step, ...field } as BindableStep;
  const value = isSame(changed, step)
    ? draft
    : replaceStep(draft, screen.cursor.selected, changed);
  return { isValid: true, value };
}

function inputDraft(
  screen: EditorScreen,
  mode: Extract<EditorMode, { kind: 'input-form' }>,
): Checked<StepDraft> {
  const built = buildInput(mode.form.values);
  if (!built.isValid) return built;
  const { draft } = screen;
  if (mode.index !== null && isSame(draft.inputs[mode.index], built.value)) {
    return { isValid: true, value: draft };
  }
  return mode.index === null
    ? addInput(draft, built.value)
    : replaceInput(draft, mode.index, built.value);
}

function pickDraft(
  screen: EditorScreen,
  form: ValuesForm,
): Checked<StepDraft> | null {
  const { draft, cursor } = screen;
  const host = stepAt(draft.events, cursor.selected);
  if (host?.kind !== 'pick-first') return null;
  const built = buildPick(form.values, host);
  if (!built.isValid) return built;
  const value = isSame(built.value, host)
    ? draft
    : replaceStep(draft, cursor.selected, built.value);
  return { isValid: true, value };
}

/** A new step goes after the selected one, on its tab and at its time. */
export function beginResult(screen: EditorScreen): EditorScreen {
  if (screen.mode.kind !== 'browse') return screen;
  if (stepAt(screen.draft.events, screen.cursor.selected) === undefined) {
    return { ...screen, error: NO_HOST, notice: null };
  }
  const mode = {
    kind: 'result-form',
    form: blankResultForm(),
    isNew: true,
  } as const;
  return { ...screen, mode, ...CLEAN };
}

function resultDraft(
  screen: EditorScreen,
  mode: Extract<EditorMode, { kind: 'result-form' }>,
): Checked<StepDraft> | null {
  const { draft, cursor } = screen;
  const host = stepAt(draft.events, cursor.selected);
  if (host === undefined) return null;
  const isEdit =
    !mode.isNew && (host.kind === 'assert' || host.kind === 'extract');
  const base = isEdit
    ? host
    : { offsetMs: blockEndMs(host), pageId: host.pageId };
  const built = buildResult(mode.form.values, base);
  if (!built.isValid) return built;
  if (isEdit) {
    const value = isSame(built.value, host)
      ? draft
      : replaceStep(draft, cursor.selected, built.value);
    return { isValid: true, value };
  }
  const edit = insertStep(draft, cursor.selected, built.value);
  return edit === null ? null : { isValid: true, value: edit.draft };
}

/** Opens the form of the selected pick-first, if it can be edited. */
export function openPick(screen: EditorScreen, pick: PickFirst): EditorScreen {
  const form = pickFormOf(pick);
  if (form === null)
    return { ...screen, error: PICK_NOT_EDITABLE, notice: null };
  return { ...screen, mode: { kind: 'pick-form', form }, ...CLEAN };
}

/** The draft with the open values form applied, or why it is refused. */
export function appliedValues(screen: EditorScreen): Checked<StepDraft> | null {
  const { mode } = screen;
  if (mode.kind === 'input-form') return inputDraft(screen, mode);
  if (mode.kind === 'pick-form') return pickDraft(screen, mode.form);
  if (mode.kind === 'result-form') return resultDraft(screen, mode);
  const step = mode.kind === 'bind-form' ? bindable(screen) : null;
  return step === null || mode.kind !== 'bind-form'
    ? null
    : boundDraft(screen, step, mode.form.values);
}

/** A key in the list of inputs: open a form, or delete the selected input. */
export const panelChange: Handler<'panel'> = (screen, change, rows) => {
  if (screen.mode.kind !== 'inputs') return screen;
  if (change.action !== 'delete') return openInputForm(screen, change.action);
  const removed = withoutSelectedInput(screen);
  if (removed === null || !removed.isValid) {
    return { ...screen, error: removed?.message ?? null, notice: null };
  }
  const cursor = Math.max(
    0,
    Math.min(screen.mode.cursor, removed.value.inputs.length - 1),
  );
  return commitDraft(
    { ...screen, mode: { kind: 'inputs', cursor } },
    removed.value,
    rows,
  );
};

export function isValuesScreen({ mode }: EditorScreen): boolean {
  return isValuesMode(mode);
}
