import type { Target } from './locator.ts';

/** How deep `if` steps may nest inside each other's branches. */
export const MAX_BRANCH_DEPTH = 4;
/** How deep `not`, `all` and `any` may nest. */
export const MAX_PREDICATE_DEPTH = 4;
/** Predicates in one `all` or `any` group. */
export const MAX_GROUP_SIZE = 8;
/** How long a condition watches the page when nobody chose a window. */
export const DEFAULT_WINDOW_MS = 5000;
export const MAX_WINDOW_MS = 60_000;
/** Characters of a compared text or URL. */
export const MAX_VALUE_LENGTH = 500;
/** Characters of a regular expression. */
export const MAX_PATTERN_LENGTH = 200;
/** About ten years either way. */
export const MAX_RELATIVE_DAYS = 3660;
/** Characters of an attribute name. */
export const MAX_ATTRIBUTE_NAME_LENGTH = 64;
/** Candidates a `some` or `pick-first` looks at, at most and by default. */
export const MAX_CANDIDATES = 500;
export const DEFAULT_MAX_CANDIDATES = 100;
/** Body runs of a `repeat`, at most and by default. */
export const MAX_ITERATIONS = 100;
export const DEFAULT_MAX_ITERATIONS = 12;
/** Iterations times the `until` window: ten minutes. */
export const MAX_REPEAT_OBSERVATION_MS = 600_000;
export const MAX_REPEAT_BODY_STEPS = 50;

export type ElementState =
  'exists' | 'visible' | 'hidden' | 'enabled' | 'disabled';
export type TextOperator = 'contains' | 'equals' | 'matches';
export type NumberComparison = '<' | '<=' | '=' | '>=' | '>';
export type DateFormat =
  'iso' | 'yyyy-MM-dd' | 'dd/MM/yyyy' | 'MM/dd/yyyy' | 'd MMMM yyyy';
export const DATE_FORMATS: readonly DateFormat[] = [
  'iso',
  'yyyy-MM-dd',
  'dd/MM/yyyy',
  'MM/dd/yyyy',
  'd MMMM yyyy',
];

/** Where a text, number or date predicate reads its element. */
export type ValueSource =
  | { readonly kind: 'text' }
  | { readonly kind: 'value' }
  | { readonly kind: 'attribute'; readonly name: string };

/** A value supplied when the replay starts, by the name the recording declares. */
export type InputReference = { readonly kind: 'input'; readonly name: string };

// Compared values are references, not bare scalars: an input names its value
// without changing how a literal is stored.
export type TextValue =
  { readonly kind: 'literal'; readonly text: string } | InputReference;
export type NumberValue =
  { readonly kind: 'literal'; readonly number: number } | InputReference;
/** A day the recording itself fixes. */
export type DayValue =
  /** A calendar day, `yyyy-MM-dd`. */
  | { readonly kind: 'absolute'; readonly date: string }
  /** Today plus `days`: the day the run started, in local time. */
  | { readonly kind: 'relative'; readonly days: number };
export type DateValue = DayValue | InputReference;

export type DateRange =
  | {
      readonly kind: 'before' | 'on-or-before' | 'on' | 'on-or-after' | 'after';
      readonly date: DateValue;
    }
  | {
      readonly kind: 'between';
      readonly from: DateValue;
      readonly to: DateValue;
    };

/** A predicate that reads one element: the shapes a candidate check reuses. */
type TargetedPredicate =
  | {
      readonly kind: 'element';
      readonly target: Target;
      readonly state: ElementState;
    }
  | {
      readonly kind: 'text';
      readonly target: Target;
      readonly source: ValueSource;
      readonly operator: TextOperator;
      readonly value: TextValue;
      readonly isCaseSensitive: boolean;
    }
  | {
      readonly kind: 'number';
      readonly target: Target;
      readonly source: ValueSource;
      readonly comparison: NumberComparison;
      readonly value: NumberValue;
    }
  | {
      readonly kind: 'date';
      readonly target: Target;
      readonly source: ValueSource;
      /** Tried in order; the first that finds a date wins. */
      readonly formats: readonly DateFormat[];
      readonly range: DateRange;
    };

type WithoutTarget<T> = T extends unknown ? Omit<T, 'target'> : never;

/** A predicate read from one candidate: the shapes above without a target. */
export type CandidateCheck =
  | WithoutTarget<TargetedPredicate>
  | { readonly kind: 'not'; readonly predicate: CandidateCheck }
  | { readonly kind: 'all'; readonly predicates: readonly CandidateCheck[] }
  | { readonly kind: 'any'; readonly predicates: readonly CandidateCheck[] };

/** Something the page shows that a condition checks. */
export type Predicate =
  | TargetedPredicate
  | {
      readonly kind: 'url';
      readonly operator: TextOperator;
      readonly value: TextValue;
      readonly isCaseSensitive: boolean;
    }
  | {
      readonly kind: 'count';
      readonly target: Target;
      readonly comparison: NumberComparison;
      readonly value: NumberValue;
    }
  /** Compares the number (or money amount) an earlier `extract` settled. */
  | {
      readonly kind: 'result';
      readonly name: string;
      readonly comparison: NumberComparison;
      readonly value: NumberValue;
    }
  /** True exactly when the boolean input `name` is true. */
  | { readonly kind: 'input-is-true'; readonly name: string }
  /** True when one of the first `maxCandidates` matches satisfies `where`. */
  | {
      readonly kind: 'some';
      readonly target: Target;
      readonly where: CandidateCheck;
      readonly maxCandidates: number;
    }
  | { readonly kind: 'not'; readonly predicate: Predicate }
  | { readonly kind: 'all'; readonly predicates: readonly Predicate[] }
  | { readonly kind: 'any'; readonly predicates: readonly Predicate[] };

export type PredicateKind = Predicate['kind'];

/**
 * A predicate and how long to watch for it. Only absence after the whole
 * window is false; a page error is never false.
 */
export interface Condition {
  readonly predicate: Predicate;
  readonly windowMs: number;
}

const CALENDAR_DAY = /^(\d{4})-(\d{2})-(\d{2})$/u;
const ATTRIBUTE_NAME = /^[A-Za-z_:][-A-Za-z0-9_:.]*$/u;
const QUANTIFIER = /[*+]|\{\d+,\d*\}/u;
const LEADING_QUANTIFIER = /^(?:[*+]|\{\d+(?:,\d*)?\})/u;
const INNERMOST_GROUP = /\(([^()]*)\)/u;
/** Stands for a group already known to repeat something. */
const REPEATING = '\u0001';

// A number the way a page may write it: a sign (the Unicode minus too), then
// digit groups joined by a space, a no-break space, a narrow no-break space, a
// thin space, a dot or a comma. A tab or a newline ends the number.
const NUMBER_TEXT = String.raw`[-+\u2212]?\d+(?:[ \u00a0\u202f\u2009.,]\d+)*`;
const FIRST_NUMBER = new RegExp(NUMBER_TEXT, 'u');
const WHOLE_NUMBER = new RegExp(`^${NUMBER_TEXT}$`, 'u');
const MINUS_SIGN = /\u2212/u;
const SPACE_MARKS = /[ \u00a0\u202f\u2009]/gu;
const ZERO_INTEGER = /^[-+]?0$/u;
const GROUP_SIZE = 3;

/** One mark alone groups thousands before three digits of a non-zero integer. */
function readOneMark(token: string, mark: string): number {
  const parts = token.split(mark);
  const [integer = '', fraction = ''] = parts;
  const isGrouping =
    parts.length > 2 ||
    (fraction.length === GROUP_SIZE && !ZERO_INTEGER.test(integer));
  return Number(isGrouping ? parts.join('') : parts.join('.'));
}

function readNumber(match: string): number {
  const token = match.replace(MINUS_SIGN, '-').replace(SPACE_MARKS, '');
  const lastDot = token.lastIndexOf('.');
  const lastComma = token.lastIndexOf(',');
  if (lastDot < 0 && lastComma < 0) return Number(token);
  if (lastDot >= 0 && lastComma >= 0) {
    const [group, decimal] = lastDot > lastComma ? [',', '.'] : ['.', ','];
    return Number(token.split(group).join('').replace(decimal, '.'));
  }
  return readOneMark(token, lastDot >= 0 ? '.' : ',');
}

function finite(value: number): number {
  return Number.isFinite(value) ? value : Number.NaN;
}

/**
 * The first number in a text, `NaN` when there is none. With both marks the
 * last one is the decimal mark; one mark repeated groups; a single mark before
 * exactly three digits of a non-zero integer groups (1.234, 1,234), otherwise
 * it is decimal (1,5). The generated script carries the same rules in
 * `condition-prelude.ts`; a test holds the two to one table.
 */
export function parseLocaleNumber(text: string): number {
  const match = FIRST_NUMBER.exec(text);
  return match === null ? Number.NaN : finite(readNumber(match[0]));
}

const MAX_FRACTION_DIGITS = 100;
const THREE_DIGIT_FRACTION = /^-?[1-9]\d*\.\d{3}$/u;

/**
 * A number written so `parseWholeNumber` reads the very same value back: no
 * exponent, and a trailing zero where exactly three decimals after a single
 * mark would read as a thousands group.
 */
export function formatWholeNumber(value: number): string {
  const text = value.toLocaleString('en-US', {
    useGrouping: false,
    maximumFractionDigits: MAX_FRACTION_DIGITS,
  });
  return THREE_DIGIT_FRACTION.test(text) ? `${text}0` : text;
}

/** A number that is the whole text, as a form field takes it; else `NaN`. */
export function parseWholeNumber(text: string): number {
  const trimmed = text.trim();
  return WHOLE_NUMBER.test(trimmed) ? finite(readNumber(trimmed)) : Number.NaN;
}

/**
 * Whether a range ends before it starts. Two absolute days or two relative
 * ones can be compared now; an absolute and a relative one only on the day of
 * the replay, so they are never refused here.
 */
export function isReversedRange(from: DateValue, to: DateValue): boolean {
  if (from.kind === 'absolute' && to.kind === 'absolute') {
    return to.date < from.date;
  }
  return from.kind === 'relative' && to.kind === 'relative'
    ? to.days < from.days
    : false;
}

/** Whether text is a real calendar day written `yyyy-MM-dd`. */
export function isCalendarDay(text: unknown): text is string {
  const match = typeof text === 'string' ? CALENDAR_DAY.exec(text) : null;
  if (match === null) return false;
  const [year, month, day] = match.slice(1).map(Number) as [
    number,
    number,
    number,
  ];
  // setUTCFullYear keeps a year below 100 as written; Date.UTC reads it as 19xx.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * Whether a group that repeats something, or chooses between alternatives
 * (which may overlap), is itself repeated: `(a+)+`, `(.*a){12}`, `(a|a)+`.
 */
function repeatsRepetition(pattern: string): boolean {
  let rest = pattern
    .replace(/\\./gsu, 'a')
    .replace(/\[(?:[^\]\\]|\\.)*\]/gu, 'a');
  for (
    let match = INNERMOST_GROUP.exec(rest);
    match !== null;
    match = INNERMOST_GROUP.exec(rest)
  ) {
    const inner = match[1] ?? '';
    const isRepeating =
      QUANTIFIER.test(inner) ||
      inner.includes('|') ||
      inner.includes(REPEATING);
    const after = rest.slice(match.index + match[0].length);
    if (isRepeating && LEADING_QUANTIFIER.test(after)) return true;
    rest = `${rest.slice(0, match.index)}${isRepeating ? REPEATING : 'a'}${after}`;
  }
  return false;
}

/**
 * Whether a regular expression is short, compiles with the `u` flag and never
 * repeats a repeating group, the shape that backtracks without bound.
 */
export function isSafePattern(pattern: string): boolean {
  if (pattern.length > MAX_PATTERN_LENGTH || repeatsRepetition(pattern)) {
    return false;
  }
  try {
    return new RegExp(pattern, 'u').source !== '';
  } catch {
    return false;
  }
}

/** Whether text is an HTML attribute name the replay may read. */
export function isAttributeName(name: string): boolean {
  return name.length <= MAX_ATTRIBUTE_NAME_LENGTH && ATTRIBUTE_NAME.test(name);
}
