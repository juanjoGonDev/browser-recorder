import {
  type Condition,
  type DateFormat,
  type DateRange,
  type DateValue,
  type ElementState,
  formatWholeNumber,
  type NumberComparison,
  type Predicate,
  type PredicateKind,
  type NumberValue,
  type TextOperator,
  type TextValue,
  type ValueSource,
} from '../../shared/domain/condition.ts';
import type { Target } from '../../shared/domain/locator.ts';

/** A check one clause of the condition form makes. */
export type CheckKind = Exclude<
  PredicateKind,
  'not' | 'all' | 'any' | 'input-is-true' | 'some'
>;
export type ClauseField =
  | 'check'
  | 'negate'
  | 'target'
  | 'state'
  | 'source'
  | 'attribute'
  | 'operator'
  | 'value'
  | 'case'
  | 'formats';
/** One clause, every field as the text the form shows or cycles. */
export type Clause = Readonly<Record<ClauseField, string>>;
export type FormField = 'window' | 'join' | ClauseField;

/** The condition of an `if`, open for editing: one group of clauses. */
export interface ConditionForm {
  /** What a clause can look at: the targets of steps on the `if`'s tab. */
  readonly targets: readonly Target[];
  readonly join: 'all' | 'any';
  /** Seconds, as typed. */
  readonly window: string;
  readonly clauses: readonly Clause[];
  /** The focused row of `formRows`, and the caret of a typed field. */
  readonly focus: number;
  readonly caret: number;
}

export interface FormRow {
  readonly field: FormField;
  /** The clause the field belongs to; `null` for the window and the join. */
  readonly clause: number | null;
}

export const CHECKS: readonly CheckKind[] = [
  'element',
  'text',
  'url',
  'count',
  'number',
  'date',
];
export const STATES: readonly ElementState[] = [
  'visible',
  'hidden',
  'exists',
  'enabled',
  'disabled',
];
export const TEXT_OPERATORS: readonly TextOperator[] = [
  'contains',
  'equals',
  'matches',
];
export const COMPARISONS: readonly NumberComparison[] = [
  '<',
  '<=',
  '=',
  '>=',
  '>',
];
export const RANGES: readonly DateRange['kind'][] = [
  'before',
  'on-or-before',
  'on',
  'on-or-after',
  'after',
  'between',
];
export const SOURCES: readonly ValueSource['kind'][] = [
  'text',
  'value',
  'attribute',
];
export const FORMATS: readonly DateFormat[] = [
  'dd/MM/yyyy',
  'MM/dd/yyyy',
  'd MMMM yyyy',
  'yyyy-MM-dd',
  'iso',
];
const OPERATORS: Readonly<Record<CheckKind, readonly string[]>> = {
  element: [],
  text: TEXT_OPERATORS,
  url: TEXT_OPERATORS,
  count: COMPARISONS,
  number: COMPARISONS,
  date: RANGES,
};
const CHOICES: Partial<Record<ClauseField, readonly string[]>> = {
  check: CHECKS,
  negate: ['no', 'yes'],
  state: STATES,
  source: SOURCES,
  case: ['any', 'exact'],
};
const READ = ['source', 'attribute'] as const;
const MS_PER_SECOND = 1000;
export const RANGE_SEPARATOR = '..';
const FIELDS: Readonly<Record<CheckKind, readonly ClauseField[]>> = {
  element: ['check', 'negate', 'target', 'state'],
  text: ['check', 'negate', 'target', ...READ, 'operator', 'value', 'case'],
  url: ['check', 'negate', 'operator', 'value', 'case'],
  count: ['check', 'negate', 'target', 'operator', 'value'],
  number: ['check', 'negate', 'target', ...READ, 'operator', 'value'],
  date: ['check', 'negate', 'target', ...READ, 'operator', 'value', 'formats'],
};
/** The check a clause makes; an unknown one reads as an element check. */
export function checkOf(clause: Clause): CheckKind {
  return CHECKS.find((check) => check === clause.check) ?? 'element';
}

/** A new clause: the first target is visible, or else any URL. */
export function newClause(targetCount: number): Clause {
  const hasTarget = targetCount > 0;
  return {
    check: hasTarget ? 'element' : 'url',
    negate: 'no',
    target: '0',
    state: 'visible',
    source: 'text',
    attribute: '',
    operator: hasTarget ? '' : 'contains',
    value: hasTarget ? '' : '/',
    case: 'any',
    formats: 'dd/MM/yyyy',
  };
}

/** The fields a clause shows, adapted to its check and read source. */
export function clauseFields(clause: Clause): readonly ClauseField[] {
  return FIELDS[checkOf(clause)].filter(
    (field) => field !== 'attribute' || clause.source === 'attribute',
  );
}

/** Every row of the form in focus order. */
export function formRows(form: ConditionForm): readonly FormRow[] {
  const join: FormRow[] =
    form.clauses.length > 1 ? [{ field: 'join', clause: null }] : [];
  return [
    { field: 'window', clause: null },
    ...join,
    ...form.clauses.flatMap((clause, at) =>
      clauseFields(clause).map((field) => ({ field, clause: at })),
    ),
  ];
}

/** The values a choice cycles through, or `null` for a typed field. */
export function optionsOf(
  field: ClauseField,
  clause: Clause,
  targetCount: number,
): readonly string[] | null {
  if (field === 'target') {
    return Array.from({ length: targetCount }, (_, at) => String(at));
  }
  if (field === 'operator') return OPERATORS[checkOf(clause)];
  if (field !== 'formats') return CHOICES[field] ?? null;
  return FORMATS.some((format) => format === clause.formats)
    ? FORMATS
    : [...FORMATS, clause.formats];
}

/** The next choice; a new check keeps the operator only if it still applies. */
export function cycleClause(
  clause: Clause,
  { field, delta }: { readonly field: ClauseField; readonly delta: number },
  targetCount: number,
): Clause {
  const options = optionsOf(field, clause, targetCount);
  if (options === null || options.length === 0) return clause;
  const at = options.indexOf(clause[field]);
  const index =
    (((at + delta) % options.length) + options.length) % options.length;
  const next = { ...clause, [field]: options[index] ?? clause[field] };
  const operators = OPERATORS[checkOf(next)];
  const [first = ''] = operators;
  return operators.includes(next.operator)
    ? next
    : { ...next, operator: first };
}

function targetKey(target: Target): string {
  return JSON.stringify([target.locator, target.nth, target.framePath]);
}

/** The same element: description aside, two targets locate alike. */
export function isSameTarget(first: Target, second: Target): boolean {
  return targetKey(first) === targetKey(second);
}

function targetText(target: Target, targets: readonly Target[]): string {
  return String(targets.findIndex((each) => isSameTarget(each, target)));
}

function sourceFields(source: ValueSource): Partial<Clause> {
  const attribute = source.kind === 'attribute' ? source.name : '';
  return { source: source.kind, attribute };
}

// Only literals reach these: `clauseOf` leaves a check on an input to the file.
function literalText(value: TextValue | NumberValue): string {
  if (value.kind === 'input') return '';
  return 'text' in value ? value.text : formatWholeNumber(value.number);
}

function dayText(day: DateValue): string {
  if (day.kind === 'input') return '';
  if (day.kind === 'absolute') return day.date;
  if (day.days === 0) return 'today';
  return day.days > 0 ? `+${String(day.days)}` : String(day.days);
}

function rangeText(range: DateRange): string {
  return range.kind === 'between'
    ? `${dayText(range.from)}${RANGE_SEPARATOR}${dayText(range.to)}`
    : dayText(range.date);
}

type Leaf = Extract<Predicate, { kind: CheckKind }>;

/** The fields of one check: only those it has are filled in. */
function fieldsOf(leaf: Leaf, targets: readonly Target[]): Partial<Clause> {
  return {
    check: leaf.kind,
    ...('target' in leaf ? { target: targetText(leaf.target, targets) } : {}),
    ...('source' in leaf ? sourceFields(leaf.source) : {}),
    ...('state' in leaf ? { state: leaf.state } : {}),
    ...('operator' in leaf
      ? {
          operator: leaf.operator,
          value: literalText(leaf.value),
          case: leaf.isCaseSensitive ? 'exact' : 'any',
        }
      : {}),
    ...('comparison' in leaf
      ? { operator: leaf.comparison, value: literalText(leaf.value) }
      : {}),
    ...('range' in leaf
      ? {
          operator: leaf.range.kind,
          value: rangeText(leaf.range),
          formats: leaf.formats.join(','),
        }
      : {}),
  };
}

function daysOf(range: DateRange): readonly DateValue[] {
  return range.kind === 'between' ? [range.from, range.to] : [range.date];
}

function refersToInput(leaf: Leaf): boolean {
  const values = [
    ...('value' in leaf ? [leaf.value] : []),
    ...('range' in leaf ? daysOf(leaf.range) : []),
  ];
  return values.some((value) => value.kind === 'input');
}

/**
 * A check, or a negated one; `null` for a group, which the form cannot nest,
 * and for a check on an input, which it does not edit.
 */
function clauseOf(
  predicate: Predicate,
  targets: readonly Target[],
): Clause | null {
  if (predicate.kind === 'not') {
    const inner = clauseOf(predicate.predicate, targets);
    return inner === null || inner.negate === 'yes'
      ? null
      : { ...inner, negate: 'yes' };
  }
  if (predicate.kind === 'all' || predicate.kind === 'any') return null;
  if (predicate.kind === 'some') return null;
  if (predicate.kind === 'input-is-true' || refersToInput(predicate)) {
    return null;
  }
  return { ...newClause(targets.length), ...fieldsOf(predicate, targets) };
}

/**
 * The form for a condition, or `null` when it nests deeper than one group of
 * checks. `targets` must hold every target the condition uses.
 */
export function conditionForm(
  condition: Condition,
  targets: readonly Target[],
): ConditionForm | null {
  const { predicate } = condition;
  const isGroup = predicate.kind === 'all' || predicate.kind === 'any';
  const leaves = isGroup ? predicate.predicates : [predicate];
  const clauses = leaves.map((leaf) => clauseOf(leaf, targets));
  if (clauses.some((clause) => clause === null)) return null;
  const window = String(condition.windowMs / MS_PER_SECOND);
  return {
    targets,
    join: isGroup ? predicate.kind : 'all',
    window,
    clauses: clauses as Clause[],
    focus: 0,
    caret: window.length,
  };
}
