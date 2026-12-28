import {
  DEFAULT_MAX_CANDIDATES,
  type DateFormat,
  type DateRange,
  type ElementState,
  type NumberComparison,
  type PredicateKind,
  type TextOperator,
  type ValueSource,
} from '../../shared/domain/condition.ts';

/** A check one clause of the condition form makes. */
export type CheckKind = Exclude<
  PredicateKind,
  'not' | 'all' | 'any' | 'result'
>;
/** What a candidate of a `some` check is asked: the checks that read one element. */
export type CandidateKind = 'element' | 'text' | 'number' | 'date';
export type ClauseField =
  | 'check'
  | 'negate'
  | 'target'
  | 'input'
  | 'where'
  | 'limit'
  | 'state'
  | 'source'
  | 'attribute'
  | 'operator'
  | 'value'
  | 'case'
  | 'formats';
/** One clause, every field as the text the form shows or cycles. */
export type Clause = Readonly<Record<ClauseField, string>>;

/** What a clause's choices come from: the page's targets and the inputs. */
export interface ClauseScope {
  readonly targetCount: number;
  /** The boolean inputs a clause can test. */
  readonly booleans: readonly string[];
}

export const CHECKS: readonly CheckKind[] = [
  'element',
  'text',
  'url',
  'count',
  'number',
  'date',
  'some',
  'input-is-true',
];
export const CANDIDATE_KINDS: readonly CandidateKind[] = [
  'element',
  'text',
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
export const RANGE_SEPARATOR = '..';
type ShapeKind = Exclude<CheckKind, 'some' | 'input-is-true'>;
const OPERATORS: Readonly<Record<ShapeKind, readonly string[]>> = {
  element: [],
  text: TEXT_OPERATORS,
  url: TEXT_OPERATORS,
  count: COMPARISONS,
  number: COMPARISONS,
  date: RANGES,
};
const CHOICES: Partial<Record<ClauseField, readonly string[]>> = {
  check: CHECKS,
  where: CANDIDATE_KINDS,
  negate: ['no', 'yes'],
  state: STATES,
  source: SOURCES,
  case: ['any', 'exact'],
};
const READ = ['source', 'attribute'] as const;
const COMMON = ['check', 'negate'] as const;
const FIELDS: Readonly<Record<ShapeKind, readonly ClauseField[]>> = {
  element: ['target', 'state'],
  text: ['target', ...READ, 'operator', 'value', 'case'],
  url: ['operator', 'value', 'case'],
  count: ['target', 'operator', 'value'],
  number: ['target', ...READ, 'operator', 'value'],
  date: ['target', ...READ, 'operator', 'value', 'formats'],
};
/** The check a clause makes; an unknown one reads as an element check. */
export function checkOf(clause: Clause): CheckKind {
  return CHECKS.find((check) => check === clause.check) ?? 'element';
}

/** The kind a `some` clause asks of each candidate. */
export function candidateOf(clause: Clause): CandidateKind {
  return CANDIDATE_KINDS.find((kind) => kind === clause.where) ?? 'element';
}

/** The check whose fields and operators the clause shows. */
export function shapeOf(clause: Clause): ShapeKind | null {
  const check = checkOf(clause);
  if (check === 'input-is-true') return null;
  return check === 'some' ? candidateOf(clause) : check;
}

/** A new clause: the first target is visible, or else any URL. */
export function newClause(targetCount: number): Clause {
  const hasTarget = targetCount > 0;
  return {
    check: hasTarget ? 'element' : 'url',
    negate: 'no',
    target: '0',
    input: '',
    where: 'element',
    limit: String(DEFAULT_MAX_CANDIDATES),
    state: 'visible',
    source: 'text',
    attribute: '',
    operator: hasTarget ? '' : 'contains',
    value: hasTarget ? '' : '/',
    case: 'any',
    formats: 'dd/MM/yyyy',
  };
}

function ownFields(clause: Clause): readonly ClauseField[] {
  const shape = shapeOf(clause);
  const fields = shape === null ? ['input' as const] : FIELDS[shape];
  return checkOf(clause) === 'some'
    ? ['target', 'where', ...fields.filter((field) => field !== 'target')]
    : fields;
}

/** The fields a clause shows, adapted to its check and read source. */
export function clauseFields(clause: Clause): readonly ClauseField[] {
  return [...COMMON, ...ownFields(clause)].filter(
    (field) => field !== 'attribute' || clause.source === 'attribute',
  );
}

/** The values a choice cycles through, or `null` for a typed field. */
export function optionsOf(
  field: ClauseField,
  clause: Clause,
  scope: ClauseScope,
): readonly string[] | null {
  if (field === 'target') {
    return Array.from({ length: scope.targetCount }, (_, at) => String(at));
  }
  if (field === 'input') return scope.booleans;
  if (field === 'operator') {
    const shape = shapeOf(clause);
    return shape === null ? [] : OPERATORS[shape];
  }
  if (field !== 'formats') return CHOICES[field] ?? null;
  return FORMATS.some((format) => format === clause.formats)
    ? FORMATS
    : [...FORMATS, clause.formats];
}

function operatorFor(clause: Clause): Clause {
  const shape = shapeOf(clause);
  const operators = shape === null ? [] : OPERATORS[shape];
  const [first = ''] = operators;
  return operators.includes(clause.operator)
    ? clause
    : { ...clause, operator: first };
}

/** The next choice; a new check keeps the operator only if it still applies. */
export function cycleClause(
  clause: Clause,
  { field, delta }: { readonly field: ClauseField; readonly delta: number },
  scope: ClauseScope,
): Clause {
  const options = optionsOf(field, clause, scope);
  if (options === null || options.length === 0) return clause;
  const at = options.indexOf(clause[field]);
  const index =
    (((at + delta) % options.length) + options.length) % options.length;
  return operatorFor({ ...clause, [field]: options[index] ?? clause[field] });
}
