import {
  MAX_RELATIVE_DAYS,
  MAX_VALUE_LENGTH,
  MAX_WINDOW_MS,
  isAttributeName,
  isCalendarDay,
  isSafePattern,
  type Condition,
  type DateRange,
  type DateValue,
  type Predicate,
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
  checkOf,
  type CheckKind,
  type Clause,
  type ConditionForm,
} from './condition-form.ts';

/** What an editor field accepts: the value to apply, or why it is refused. */
export type Checked<T> =
  | { readonly isValid: true; readonly value: T }
  | { readonly isValid: false; readonly message: string };

const MS_PER_SECOND = 1000;
const MAX_PAUSE_MS = 3600 * MS_PER_SECOND;
const MILLISECOND_DIGITS = 3;
// A comma is accepted too: many locales write decimals with one.
const PAUSE_PATTERN = /^(\d{1,4})(?:[.,](\d{1,3}))?$/u;
const ALLOWED_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:']);

const PAUSE_HELP = 'Type the pause in seconds, for example 1.5 (0 to 3600).';
const WINDOW_HELP = 'Type the window in seconds, for example 5 (0 to 60).';
const URL_HELP = 'Type an http or https URL.';
const PASSWORD_HELP =
  'Type the new password, or press esc to keep the current one.';

function valid<T>(value: T): Checked<T> {
  return { isValid: true, value };
}

function invalid<T>(message: string): Checked<T> {
  return { isValid: false, message };
}

function parseSeconds(text: string, maxMs: number, help: string) {
  const match = PAUSE_PATTERN.exec(text.trim());
  if (match === null) return invalid<number>(help);
  const [, seconds = '0', fraction = ''] = match;
  const ms =
    Number(seconds) * MS_PER_SECOND +
    Number(fraction.padEnd(MILLISECOND_DIGITS, '0'));
  return ms <= maxMs ? valid(ms) : invalid<number>(help);
}

/** The observation window of a condition, in seconds as typed. */
export function parseWindow(text: string): Checked<number> {
  return parseSeconds(text, MAX_WINDOW_MS, WINDOW_HELP);
}

/** Seconds as typed, `1.5` or `1,5`, to whole milliseconds. */
export function parsePause(text: string): Checked<number> {
  return parseSeconds(text, MAX_PAUSE_MS, PAUSE_HELP);
}

/** Milliseconds as the shortest seconds text `parsePause` reads back. */
export function formatSeconds(ms: number): string {
  return String(Number((ms / MS_PER_SECOND).toFixed(MILLISECOND_DIGITS)));
}

/** The URL a `goto` loads or a `wait-for-url` waits for. */
export function checkStepUrl(text: string): Checked<string> {
  const trimmed = text.trim();
  if (!URL.canParse(trimmed)) return invalid(URL_HELP);
  return ALLOWED_PROTOCOLS.has(new URL(trimmed).protocol)
    ? valid(trimmed)
    : invalid(URL_HELP);
}

/**
 * Typed text is kept as it is. A password is never shown, so an empty one is
 * refused: an Enter by mistake would erase it unseen.
 */
export function checkFillText(
  text: string,
  isSensitive: boolean,
): Checked<string> {
  return isSensitive && text === '' ? invalid(PASSWORD_HELP) : valid(text);
}

const NUMBER = /^[-+]?\d+(?:[.,]\d+)?$/u;
const RELATIVE_DAY = /^[-+]\d{1,4}$/u;

/** A refusal inside a clause, named by its number once it reaches the form. */
class FormError extends Error {}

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

function textMatch(clause: Clause) {
  const operator = oneOf(TEXT_OPERATORS, clause.operator);
  const text = clause.value;
  if (text.length > MAX_VALUE_LENGTH) {
    refuse(`keep the text to ${String(MAX_VALUE_LENGTH)} characters`);
  }
  if (operator === 'matches' && !isSafePattern(text)) {
    refuse(
      'type a pattern of at most 200 characters that never repeats a repeating group',
    );
  }
  const value = { kind: 'literal', text } as const;
  return { operator, value, isCaseSensitive: clause.case === 'exact' };
}

function comparisonOf(clause: Clause) {
  const text = clause.value.trim();
  if (!NUMBER.test(text)) refuse('type a number, such as 2 or 1.5');
  return {
    comparison: oneOf(COMPARISONS, clause.operator),
    value: { kind: 'literal', number: Number(text.replace(',', '.')) },
  } as const;
}

function dayOf(text: string): DateValue {
  const day = text.trim();
  if (day === 'today') return { kind: 'relative', days: 0 };
  const days = Number(day);
  if (RELATIVE_DAY.test(day) && Math.abs(days) <= MAX_RELATIVE_DAYS) {
    return { kind: 'relative', days };
  }
  return isCalendarDay(day)
    ? { kind: 'absolute', date: day }
    : refuse('type a day as yyyy-MM-dd, today, +N or -N');
}

function rangeOf(clause: Clause): DateRange {
  const kind = oneOf(RANGES, clause.operator);
  if (kind !== 'between') return { kind, date: dayOf(clause.value) };
  const ends = clause.value.split(RANGE_SEPARATOR);
  if (ends.length !== 2) refuse('type a range as a..b, such as today..+7');
  const [from, to] = ends.map(dayOf) as [DateValue, DateValue];
  const isReversed =
    from.kind === 'absolute' && to.kind === 'absolute' && to.date < from.date;
  return isReversed
    ? refuse('end the range on or after its start')
    : { kind, from, to };
}

type Builder = (clause: Clause, targets: readonly Target[]) => Predicate;

const BUILDERS: Readonly<Record<CheckKind, Builder>> = {
  element: (clause, targets) => ({
    kind: 'element',
    target: targetIn(clause, targets),
    state: oneOf(STATES, clause.state),
  }),
  text: (clause, targets) => ({
    kind: 'text',
    target: targetIn(clause, targets),
    source: sourceOf(clause),
    ...textMatch(clause),
  }),
  url: (clause) => ({ kind: 'url', ...textMatch(clause) }),
  count: (clause, targets) => ({
    kind: 'count',
    target: targetIn(clause, targets),
    ...comparisonOf(clause),
  }),
  number: (clause, targets) => ({
    kind: 'number',
    target: targetIn(clause, targets),
    source: sourceOf(clause),
    ...comparisonOf(clause),
  }),
  date: (clause, targets) => ({
    kind: 'date',
    target: targetIn(clause, targets),
    source: sourceOf(clause),
    formats: clause.formats.split(',').map((format) => oneOf(FORMATS, format)),
    range: rangeOf(clause),
  }),
};

function clausePredicate(form: ConditionForm, clause: Clause, at: number) {
  try {
    const predicate = BUILDERS[checkOf(clause)](clause, form.targets);
    return clause.negate === 'yes'
      ? ({ kind: 'not', predicate } as const)
      : predicate;
  } catch (error) {
    if (!(error instanceof FormError)) throw error;
    throw new FormError(`Condition ${String(at + 1)}: ${error.message}.`);
  }
}

/** The condition the form describes, or the first reason it cannot be one. */
export function buildCondition(form: ConditionForm): Checked<Condition> {
  const windowMs = parseWindow(form.window);
  if (!windowMs.isValid) return windowMs;
  try {
    const predicates = form.clauses.map((clause, at) =>
      clausePredicate(form, clause, at),
    );
    const [only] = predicates;
    const predicate: Predicate =
      predicates.length === 1 && only !== undefined
        ? only
        : { kind: form.join, predicates };
    return valid({ predicate, windowMs: windowMs.value });
  } catch (error) {
    if (error instanceof FormError) return invalid(error.message);
    throw error;
  }
}
