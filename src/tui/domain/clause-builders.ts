import {
  MAX_VALUE_LENGTH,
  isAttributeName,
  isReversedRange,
  isSafePattern,
  parseWholeNumber,
  type CandidateCheck,
  type DateRange,
  type DateValue,
  type NumberValue,
  type Predicate,
  type TextValue,
  type ValueSource,
} from '../../shared/domain/condition.ts';
import type { Target } from '../../shared/domain/locator.ts';
import {
  COMPARISONS,
  FORMATS,
  RANGES,
  RANGE_SEPARATOR,
  SOURCES,
  STATES,
  TEXT_OPERATORS,
  candidateOf,
  checkOf,
  type CandidateKind,
  type CheckKind,
  type Clause,
} from './condition-clauses.ts';
import type { ConditionForm } from './condition-form.ts';
import { readDay } from './day-text.ts';
import { readReference } from './input-reference.ts';

/** A refusal inside a clause, named by its number once it reaches the form. */
export class FormError extends Error {}

function refuse(message: string): never {
  throw new FormError(message);
}

function oneOf<T extends string>(options: readonly T[], value: string): T {
  return options.find((option) => option === value) ?? refuse('pick a value');
}

function targetIn(clause: Clause, targets: readonly Target[]): Target {
  return (
    targets[Number(clause.target)] ??
    refuse('pick a target; no step on this tab has one')
  );
}

function sourceOf(clause: Clause): ValueSource {
  const kind = oneOf(SOURCES, clause.source);
  if (kind !== 'attribute') return { kind };
  const name = clause.attribute.trim();
  return isAttributeName(name)
    ? { kind, name }
    : refuse('type an attribute name, such as datetime');
}

function textValue(clause: Clause, operator: string): TextValue {
  const name = readReference(clause.value);
  if (name !== null) return { kind: 'input', name };
  const text = clause.value;
  if (text.length > MAX_VALUE_LENGTH) {
    refuse(`keep the text to ${String(MAX_VALUE_LENGTH)} characters`);
  }
  if (operator === 'matches' && !isSafePattern(text)) {
    refuse(
      'type a pattern of at most 200 characters that never repeats a repeating group',
    );
  }
  return { kind: 'literal', text };
}

function textMatch(clause: Clause) {
  const operator = oneOf(TEXT_OPERATORS, clause.operator);
  const value = textValue(clause, operator);
  return { operator, value, isCaseSensitive: clause.case === 'exact' };
}

function numberValue(clause: Clause): NumberValue {
  const name = readReference(clause.value);
  if (name !== null) return { kind: 'input', name };
  const number = parseWholeNumber(clause.value);
  if (Number.isNaN(number)) refuse('type a number, such as 2 or 1.5');
  return { kind: 'literal', number };
}

function comparisonOf(clause: Clause) {
  return {
    comparison: oneOf(COMPARISONS, clause.operator),
    value: numberValue(clause),
  };
}

function dayOf(text: string): DateValue {
  const name = readReference(text);
  if (name !== null) return { kind: 'input', name };
  return readDay(text) ?? refuse('type a day as yyyy-MM-dd, today, +N or -N');
}

function rangeOf(clause: Clause): DateRange {
  const kind = oneOf(RANGES, clause.operator);
  if (kind !== 'between') return { kind, date: dayOf(clause.value) };
  const ends = clause.value.split(RANGE_SEPARATOR);
  if (ends.length !== 2) refuse('type a range as a..b, such as today..+7');
  const [from, to] = ends.map(dayOf) as [DateValue, DateValue];
  return isReversedRange(from, to)
    ? refuse('end the range on or after its start')
    : { kind, from, to };
}

/** What each candidate of a `some` is asked, and what a targeted check reads. */
const BODIES: Readonly<
  Record<CandidateKind, (clause: Clause) => CandidateCheck>
> = {
  element: (clause) => ({
    kind: 'element',
    state: oneOf(STATES, clause.state),
  }),
  text: (clause) => ({
    kind: 'text',
    source: sourceOf(clause),
    ...textMatch(clause),
  }),
  number: (clause) => ({
    kind: 'number',
    source: sourceOf(clause),
    ...comparisonOf(clause),
  }),
  date: (clause) => ({
    kind: 'date',
    source: sourceOf(clause),
    formats: clause.formats.split(',').map((format) => oneOf(FORMATS, format)),
    range: rangeOf(clause),
  }),
};

/** The check a candidate is asked, from the fields of a clause. */
export function buildCandidate(clause: Clause): CandidateCheck {
  return BODIES[candidateOf(clause)](clause);
}

interface Scope {
  readonly targets: readonly Target[];
  readonly inputs: readonly string[];
}

type Builder = (clause: Clause, scope: Scope) => Predicate;

function targeted(kind: CandidateKind): Builder {
  return (clause, { targets }) => {
    const { kind: bodyKind, ...rest } = BODIES[kind](clause);
    return {
      kind: bodyKind,
      target: targetIn(clause, targets),
      ...rest,
    } as Predicate;
  };
}

function inputIsTrue(clause: Clause, { inputs }: Scope): Predicate {
  return inputs.includes(clause.input)
    ? { kind: 'input-is-true', name: clause.input }
    : refuse('pick a boolean input; declare one with n first');
}

function some(clause: Clause, { targets }: Scope): Predicate {
  const maxCandidates = Number(clause.limit);
  return {
    kind: 'some',
    target: targetIn(clause, targets),
    where: BODIES[candidateOf(clause)](clause),
    maxCandidates,
  };
}

const BUILDERS: Readonly<Record<CheckKind, Builder>> = {
  element: targeted('element'),
  text: targeted('text'),
  number: targeted('number'),
  date: targeted('date'),
  url: (clause) => ({ kind: 'url', ...textMatch(clause) }),
  count: (clause, { targets }) => ({
    kind: 'count',
    target: targetIn(clause, targets),
    ...comparisonOf(clause),
  }),
  'input-is-true': inputIsTrue,
  some,
};

/** The predicate of one clause, or the reason it cannot be one. */
export function buildClause(
  form: ConditionForm,
  clause: Clause,
  at: number,
): Predicate {
  try {
    const predicate = BUILDERS[checkOf(clause)](clause, form);
    return clause.negate === 'yes' ? { kind: 'not', predicate } : predicate;
  } catch (error) {
    if (!(error instanceof FormError)) throw error;
    throw new FormError(`Condition ${String(at + 1)}: ${error.message}.`);
  }
}
