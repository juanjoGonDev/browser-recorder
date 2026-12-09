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

/** Something the page shows that a condition checks. */
export type Predicate =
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
    }
  /** True exactly when the boolean input `name` is true. */
  | { readonly kind: 'input-is-true'; readonly name: string }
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

/** Whether text is a real calendar day written `yyyy-MM-dd`. */
export function isCalendarDay(text: unknown): text is string {
  const match = typeof text === 'string' ? CALENDAR_DAY.exec(text) : null;
  if (match === null) return false;
  const [year, month, day] = match.slice(1).map(Number) as [
    number,
    number,
    number,
  ];
  const date = new Date(Date.UTC(year, month - 1, day));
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
