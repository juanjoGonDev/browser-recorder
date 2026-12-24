import {
  MAX_VALUE_LENGTH,
  type CandidateCheck,
} from '../../shared/domain/condition.ts';
import type { Locator } from '../../shared/domain/locator.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import { FormError, buildCandidate } from './clause-builders.ts';
import {
  CANDIDATE_KINDS,
  clauseFields,
  newClause,
  optionsOf,
  type Clause,
  type ClauseField,
} from './condition-clauses.ts';
import { candidateClause } from './condition-form.ts';
import { formatSeconds, parseWindow, type Checked } from './editor-input.ts';
import type { FieldSpec, ValuesForm } from './values-form-types.ts';
import { startForm } from './values-form.ts';

export type PickFirst = Extract<RecordingEvent, { kind: 'pick-first' }>;
type Values = ValuesForm['values'];
type LocatorKind = Locator['kind'];

const LOCATORS: readonly LocatorKind[] = [
  'css',
  'role',
  'test-id',
  'label',
  'placeholder',
  'text',
];
const ACTIONS = ['click', 'fill'];
const IF_NONE = ['fail', 'skip'];
const NO_TARGETS = { targetCount: 0, booleans: [] } as const;
const TEXT_LABELS: Readonly<Record<LocatorKind, string>> = {
  css: 'Selector',
  role: 'Name',
  'test-id': 'Test id',
  label: 'Label',
  placeholder: 'Placeholder',
  text: 'Text',
};
const FIELD_LABELS: Partial<Record<ClauseField, string>> = {
  state: 'State',
  source: 'Read',
  attribute: 'Attribute',
  operator: 'Operator',
  value: 'Value',
  case: 'Case',
  formats: 'Formats',
};
/** Said when a pick-first's check is a group the form cannot edit. */
export const PICK_NOT_EDITABLE =
  'This check combines several conditions; change it in the file.';

function locatorKindOf(values: Values): LocatorKind {
  return LOCATORS.find((kind) => kind === values['locator']) ?? 'css';
}

export function locatorTexts(locator: Locator): Record<string, string> {
  const { kind } = locator;
  if (kind === 'test-id') return { locator: kind, text: locator.testId };
  if (kind === 'role') {
    return { locator: kind, role: locator.role, text: locator.name };
  }
  return {
    locator: kind,
    text: kind === 'css' ? locator.selector : locator.text,
  };
}

/** The clause the check rows of the form stand for. */
export function pickClause(values: Values): Clause {
  const fields = Object.fromEntries(
    Object.entries(values).filter(([id]) => id in newClause(0)),
  );
  return { ...newClause(0), ...fields, where: values['check'] ?? 'element' };
}

function textRow(kind: LocatorKind): FieldSpec {
  return { id: 'text', label: TEXT_LABELS[kind], kind: 'text' };
}

function checkRows(values: Values): readonly FieldSpec[] {
  const clause = pickClause(values);
  const own = clauseFields(clause).filter((field) => field in FIELD_LABELS);
  return own.map((field): FieldSpec => {
    const options = optionsOf(field, clause, NO_TARGETS);
    const label = FIELD_LABELS[field] ?? field;
    return options === null
      ? { id: field, label, kind: 'text' }
      : { id: field, label, kind: 'choice', options };
  });
}

export function locatorRows(values: Values): readonly FieldSpec[] {
  const kind = locatorKindOf(values);
  return [
    { id: 'locator', label: 'Locator', kind: 'choice', options: LOCATORS },
    ...(kind === 'role'
      ? [{ id: 'role', label: 'Role', kind: 'text' } satisfies FieldSpec]
      : []),
    textRow(kind),
  ];
}

/** The rows of the pick-first form: where to look, what to ask, what to do. */
export function pickRows(values: Values): readonly FieldSpec[] {
  return [
    ...locatorRows(values),
    { id: 'check', label: 'Check', kind: 'choice', options: CANDIDATE_KINDS },
    ...checkRows(values),
    { id: 'action', label: 'Action', kind: 'choice', options: ACTIONS },
    ...(values['action'] === 'fill' && values['hasText'] === 'yes'
      ? [{ id: 'fill', label: 'Text', kind: 'text' } satisfies FieldSpec]
      : []),
    { id: 'window', label: 'Window (s)', kind: 'text' },
    { id: 'ifNone', label: 'If none', kind: 'choice', options: IF_NONE },
  ];
}

function fillText(pick: PickFirst): Record<string, string> {
  const { action } = pick;
  if (action.kind !== 'fill') return { hasText: 'no', fill: '' };
  const isText = typeof action.value === 'string';
  return { hasText: isText ? 'yes' : 'no', fill: isText ? action.value : '' };
}

/** The form of a pick-first, or `null` when its check is a group. */
export function pickFormOf(pick: PickFirst): ValuesForm | null {
  const clause = candidateClause(pick.where);
  if (clause === null) return null;
  return startForm({
    ...clause,
    ...locatorTexts(pick.target.locator),
    check: pick.where.kind,
    action: pick.action.kind,
    window: formatSeconds(pick.windowMs),
    ifNone: pick.ifNone,
    ...fillText(pick),
  });
}

/** After a choice, an operator the new check lacks falls back to its first. */
export function settlePick(form: ValuesForm): ValuesForm {
  const clause = pickClause(form.values);
  const options = optionsOf('operator', clause, NO_TARGETS) ?? [];
  const operator = form.values['operator'] ?? '';
  const [first = ''] = options;
  if (options.length === 0 || options.includes(operator)) return form;
  return { ...form, values: { ...form.values, operator: first } };
}

export function locatorOf(values: Values): Locator {
  const kind = locatorKindOf(values);
  const text = values['text'] ?? '';
  if (text.trim() === '') {
    throw new FormError(`${TEXT_LABELS[kind]}: type a value.`);
  }
  if (text.length > MAX_VALUE_LENGTH) {
    throw new FormError(
      `${TEXT_LABELS[kind]}: keep it to ${String(MAX_VALUE_LENGTH)} characters.`,
    );
  }
  if (kind === 'role') {
    return { kind, role: (values['role'] ?? '').trim(), name: text };
  }
  if (kind === 'css') return { kind, selector: text };
  if (kind === 'test-id') return { kind, testId: text };
  return { kind, text };
}

function whereOf(values: Values): CandidateCheck {
  try {
    return buildCandidate(pickClause(values));
  } catch (error) {
    if (!(error instanceof FormError)) throw error;
    throw new FormError(`Check: ${error.message}.`);
  }
}

function actionOf(values: Values, pick: PickFirst): PickFirst['action'] {
  if (values['action'] !== 'fill') return { kind: 'click' };
  const { action } = pick;
  const kept = action.kind === 'fill' ? action.value : '';
  return {
    kind: 'fill',
    value: values['hasText'] === 'yes' ? (values['fill'] ?? '') : kept,
  };
}

/** The pick-first the form describes, or the first reason it cannot be one. */
export function buildPick(values: Values, pick: PickFirst): Checked<PickFirst> {
  const windowMs = parseWindow(values['window'] ?? '');
  if (!windowMs.isValid) return windowMs;
  try {
    const locator = locatorOf(values);
    const isMoved =
      JSON.stringify(locator) !== JSON.stringify(pick.target.locator);
    const description = isMoved
      ? (values['text'] ?? '')
      : pick.target.description;
    const built: PickFirst = {
      ...pick,
      target: { ...pick.target, locator, nth: null, description },
      where: whereOf(values),
      action: actionOf(values, pick),
      windowMs: windowMs.value,
      ifNone: values['ifNone'] === 'skip' ? 'skip' : 'fail',
    };
    return { isValid: true, value: built };
  } catch (error) {
    if (error instanceof FormError) {
      return { isValid: false, message: error.message };
    }
    throw error;
  }
}
