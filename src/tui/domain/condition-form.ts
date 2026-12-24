import {
  formatWholeNumber,
  type CandidateCheck,
  type Condition,
  type DateRange,
  type DateValue,
  type Predicate,
  type NumberValue,
  type TextValue,
  type ValueSource,
} from '../../shared/domain/condition.ts';
import type { Target } from '../../shared/domain/locator.ts';
import {
  CANDIDATE_KINDS,
  RANGE_SEPARATOR,
  clauseFields,
  newClause,
  type CandidateKind,
  type CheckKind,
  type Clause,
  type ClauseField,
} from './condition-clauses.ts';
import { dayText } from './day-text.ts';
import { referenceText } from './input-reference.ts';

const MS_PER_SECOND = 1000;
type ShapeKind = Exclude<CheckKind, 'some' | 'input-is-true'>;
export type FormField =
  'window' | 'join' | 'iterations' | 'exhausted' | ClauseField;

/** What only the condition of a `repeat` has: how long it keeps going. */
export interface RepeatHeader {
  /** Whole iterations, as typed. */
  readonly iterations: string;
  readonly exhausted: 'fail' | 'continue';
}

/** The condition of an `if`, open for editing: one group of clauses. */
export interface ConditionForm {
  /** What a clause can look at: the targets of steps on the `if`'s tab. */
  readonly targets: readonly Target[];
  /** The names of the boolean inputs a clause can test. */
  readonly inputs: readonly string[];
  /** Set when the condition is a `repeat`'s `until`. */
  readonly repeat: RepeatHeader | null;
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

/** Every row of the form in focus order. */
export function formRows(form: ConditionForm): readonly FormRow[] {
  const join: FormRow[] =
    form.clauses.length > 1 ? [{ field: 'join', clause: null }] : [];
  const header: FormRow[] =
    form.repeat === null
      ? []
      : [
          { field: 'iterations', clause: null },
          { field: 'exhausted', clause: null },
        ];
  return [
    { field: 'window', clause: null },
    ...header,
    ...join,
    ...form.clauses.flatMap((clause, at) =>
      clauseFields(clause).map((field) => ({ field, clause: at })),
    ),
  ];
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

function literalText(value: TextValue | NumberValue): string {
  if (value.kind === 'input') return referenceText(value.name);
  return 'text' in value ? value.text : formatWholeNumber(value.number);
}

function dayOf(day: DateValue): string {
  return day.kind === 'input' ? referenceText(day.name) : dayText(day);
}

function rangeText(range: DateRange): string {
  return range.kind === 'between'
    ? `${dayOf(range.from)}${RANGE_SEPARATOR}${dayOf(range.to)}`
    : dayOf(range.date);
}

type Leaf = Extract<Predicate, { kind: ShapeKind }> | CandidateLeaf;
type CandidateLeaf = Extract<CandidateCheck, { kind: CandidateKind }>;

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

function isCandidateLeaf(check: CandidateCheck): check is CandidateLeaf {
  return CANDIDATE_KINDS.some((kind) => kind === check.kind);
}

/** The fields of a candidate check the form edits; `null` for a group. */
export function candidateClause(where: CandidateCheck): Clause | null {
  if (!isCandidateLeaf(where)) return null;
  return { ...newClause(0), ...fieldsOf(where, []), where: where.kind };
}

function someFields(
  predicate: Extract<Predicate, { kind: 'some' }>,
  targets: readonly Target[],
): Partial<Clause> | null {
  const { where } = predicate;
  if (!isCandidateLeaf(where)) return null;
  return {
    ...fieldsOf(where, targets),
    check: 'some',
    where: where.kind,
    target: targetText(predicate.target, targets),
    limit: String(predicate.maxCandidates),
  };
}

function leafFields(
  predicate: Predicate,
  targets: readonly Target[],
): Partial<Clause> | null {
  if (predicate.kind === 'input-is-true') {
    return { check: 'input-is-true', input: predicate.name };
  }
  if (predicate.kind === 'some') return someFields(predicate, targets);
  if (predicate.kind === 'all' || predicate.kind === 'any') return null;
  if (predicate.kind === 'result') return null;
  return predicate.kind === 'not' ? null : fieldsOf(predicate, targets);
}

/**
 * A check, or a negated one; `null` for a group, which the form cannot nest,
 * and for a candidate check that is itself a group or a negation.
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
  const fields = leafFields(predicate, targets);
  return fields === null ? null : { ...newClause(targets.length), ...fields };
}

/**
 * The form for a condition, or `null` when it nests deeper than one group of
 * checks. `targets` must hold every target the condition uses.
 */
export function conditionForm(
  condition: Condition,
  scope: {
    readonly targets: readonly Target[];
    readonly inputs: readonly string[];
    readonly repeat?: RepeatHeader;
  },
): ConditionForm | null {
  const { targets, inputs, repeat = null } = scope;
  const { predicate } = condition;
  const isGroup = predicate.kind === 'all' || predicate.kind === 'any';
  const leaves = isGroup ? predicate.predicates : [predicate];
  const clauses = leaves.map((leaf) => clauseOf(leaf, targets));
  if (clauses.some((clause) => clause === null)) return null;
  const window = String(condition.windowMs / MS_PER_SECOND);
  return {
    targets,
    inputs,
    repeat,
    join: isGroup ? predicate.kind : 'all',
    window,
    clauses: clauses as Clause[],
    focus: 0,
    caret: window.length,
  };
}
