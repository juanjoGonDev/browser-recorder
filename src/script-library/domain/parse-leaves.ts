import {
  DATE_FORMATS,
  MAX_ATTRIBUTE_NAME_LENGTH,
  MAX_GROUP_SIZE,
  MAX_PATTERN_LENGTH,
  MAX_RELATIVE_DAYS,
  MAX_VALUE_LENGTH,
  MAX_WINDOW_MS,
  type DateFormat,
  type DateRange,
  type DateValue,
  type ElementState,
  type NumberComparison,
  type NumberValue,
  type TextOperator,
  type TextValue,
  type ValueSource,
  isAttributeName,
  isCalendarDay,
  isReversedRange,
  isSafePattern,
} from '../../shared/domain/condition.ts';
import type { Locator, Target } from '../../shared/domain/locator.ts';
import { failRecording as fail } from '../../shared/domain/recording-format-error.ts';
import { readInputReference } from './parse-value-sources.ts';

/** An object read from the file and where it sits, for error messages. */
export interface Node {
  readonly fields: Readonly<Record<string, unknown>>;
  readonly field: string;
}

export const ELEMENT_STATES: readonly ElementState[] = [
  'exists',
  'visible',
  'hidden',
  'enabled',
  'disabled',
];
const TEXT_OPERATORS: readonly TextOperator[] = [
  'contains',
  'equals',
  'matches',
];
const COMPARISONS: readonly NumberComparison[] = ['<', '<=', '=', '>=', '>'];
const RANGE_KINDS: readonly DateRange['kind'][] = [
  'before',
  'on-or-before',
  'on',
  'on-or-after',
  'after',
  'between',
];
const SOURCE_KINDS: readonly ValueSource['kind'][] = [
  'text',
  'value',
  'attribute',
];
const LOCATOR_FIELDS: Readonly<Record<Locator['kind'], readonly string[]>> = {
  'test-id': ['testId'],
  role: ['role', 'name'],
  label: ['text'],
  placeholder: ['text'],
  text: ['text'],
  css: ['selector'],
};

export function nodeOf(value: unknown, field: string): Node {
  const isObject =
    typeof value === 'object' && value !== null && !Array.isArray(value);
  return isObject
    ? { fields: value as Node['fields'], field }
    : fail(field, 'an object');
}

const INDEX = /^\d+$/u;

export function pathOf(node: Node, name: string): string {
  return INDEX.test(name) ? `${node.field}[${name}]` : `${node.field}.${name}`;
}

export function itemsOf(list: readonly unknown[], field: string): Node {
  return { fields: Object.fromEntries(list.entries()), field };
}

export function child(node: Node, name: string): Node {
  return nodeOf(node.fields[name], pathOf(node, name));
}

export function pick<T extends string>(
  node: Node,
  name: string,
  allowed: readonly T[],
): T {
  const value = node.fields[name];
  return allowed.some((option) => option === value)
    ? (value as T)
    : fail(pathOf(node, name), `one of ${allowed.join(', ')}`);
}

export function text(node: Node, name: string, maxLength: number): string {
  const value = node.fields[name];
  const isText = typeof value === 'string' && value.length <= maxLength;
  return isText
    ? value
    : fail(pathOf(node, name), `text of at most ${String(maxLength)}`);
}

function readLocator(node: Node): Locator {
  const kinds = Object.keys(LOCATOR_FIELDS) as Locator['kind'][];
  const kind = pick(node, 'kind', kinds);
  for (const name of LOCATOR_FIELDS[kind]) {
    text(node, name, Number.MAX_SAFE_INTEGER);
  }
  return node.fields as unknown as Locator;
}

export function readTarget(node: Node): Target {
  const { nth, framePath, description } = node.fields;
  const isNth = nth === null || (Number.isInteger(nth) && Number(nth) >= 0);
  const isPath =
    Array.isArray(framePath) &&
    framePath.every((frame) => typeof frame === 'string');
  if (!isNth || !isPath || typeof description !== 'string') {
    return fail(node.field, 'a target with nth, framePath and a description');
  }
  const locator = readLocator(child(node, 'locator'));
  return { locator, nth: nth as number | null, framePath, description };
}

function checkPattern(pattern: string, field: string): void {
  if (!isSafePattern(pattern)) {
    fail(
      field,
      `a valid pattern of at most ${String(MAX_PATTERN_LENGTH)} characters that never repeats a repeating group`,
    );
  }
}

export function readTextValue(node: Node): TextValue {
  const kind = pick(node, 'kind', ['literal', 'input']);
  if (kind === 'input') return readInputReference(node.fields, node.field);
  return { kind, text: text(node, 'text', MAX_VALUE_LENGTH) };
}

function readNumberValue(node: Node): NumberValue {
  const kind = pick(node, 'kind', ['literal', 'input']);
  if (kind === 'input') return readInputReference(node.fields, node.field);
  const number = node.fields['number'];
  const isNumber = typeof number === 'number' && Number.isFinite(number);
  return isNumber
    ? { kind: 'literal', number }
    : fail(pathOf(node, 'number'), 'a finite number');
}

/** Also the reader of the days an input declaration bounds itself with. */
export function readDateValue(node: Node): DateValue {
  const kind = pick(node, 'kind', ['absolute', 'relative', 'input']);
  if (kind === 'input') return readInputReference(node.fields, node.field);
  const { date, days } = node.fields;
  if (kind === 'absolute') {
    return isCalendarDay(date)
      ? { kind, date }
      : fail(pathOf(node, 'date'), 'a calendar day written yyyy-MM-dd');
  }
  const isDays =
    Number.isInteger(days) && Math.abs(Number(days)) <= MAX_RELATIVE_DAYS;
  return isDays
    ? { kind, days: days as number }
    : fail(
        pathOf(node, 'days'),
        `a whole number of days up to ${String(MAX_RELATIVE_DAYS)}`,
      );
}

export function readRange(node: Node): DateRange {
  const kind = pick(node, 'kind', RANGE_KINDS);
  if (kind !== 'between') {
    return { kind, date: readDateValue(child(node, 'date')) };
  }
  const from = readDateValue(child(node, 'from'));
  const to = readDateValue(child(node, 'to'));
  return isReversedRange(from, to)
    ? fail(pathOf(node, 'to'), 'on or after from')
    : { kind, from, to };
}

export function readSource(node: Node): ValueSource {
  const kind = pick(node, 'kind', SOURCE_KINDS);
  if (kind !== 'attribute') return { kind };
  const name = text(node, 'name', MAX_ATTRIBUTE_NAME_LENGTH);
  return isAttributeName(name)
    ? { kind, name }
    : fail(pathOf(node, 'name'), 'an attribute name');
}

export function readFormats(node: Node): readonly DateFormat[] {
  const formats = node.fields['formats'];
  const field = pathOf(node, 'formats');
  const isList =
    Array.isArray(formats) &&
    formats.length > 0 &&
    new Set(formats).size === formats.length;
  if (!isList) return fail(field, 'a list of different date formats');
  const items = itemsOf(formats, field);
  return formats.map((_format, index) =>
    pick(items, String(index), DATE_FORMATS),
  );
}

export function readTextMatch(node: Node): {
  readonly operator: TextOperator;
  readonly value: TextValue;
  readonly isCaseSensitive: boolean;
} {
  const operator = pick(node, 'operator', TEXT_OPERATORS);
  const value = readTextValue(child(node, 'value'));
  // An input in `matches` is refused with the other reference rules.
  if (operator === 'matches' && value.kind === 'literal')
    checkPattern(value.text, pathOf(node, 'value.text'));
  const isCaseSensitive = node.fields['isCaseSensitive'];
  if (typeof isCaseSensitive !== 'boolean') {
    return fail(pathOf(node, 'isCaseSensitive'), 'true or false');
  }
  return { operator, value, isCaseSensitive };
}

export function readComparison(node: Node): {
  readonly comparison: NumberComparison;
  readonly value: NumberValue;
} {
  return {
    comparison: pick(node, 'comparison', COMPARISONS),
    value: readNumberValue(child(node, 'value')),
  };
}

export function readElement(node: Node): {
  readonly target: Target;
  readonly source: ValueSource;
} {
  return {
    target: readTarget(child(node, 'target')),
    source: readSource(child(node, 'source')),
  };
}

/** A list of 1 to `MAX_GROUP_SIZE` items, each read by `readItem`. */
export function readGroup<T>(
  node: Node,
  readItem: (item: Node) => T,
): readonly T[] {
  const list = node.fields['predicates'];
  const isGroup =
    Array.isArray(list) && list.length > 0 && list.length <= MAX_GROUP_SIZE;
  if (!isGroup) {
    return fail(
      pathOf(node, 'predicates'),
      `a list of 1 to ${String(MAX_GROUP_SIZE)} predicates`,
    );
  }
  const items = itemsOf(list, pathOf(node, 'predicates'));
  return list.map((_item, index) => readItem(child(items, String(index))));
}

/** A window in milliseconds; `fallback` stands for an omitted one. */
export function readWindow(node: Node, fallback?: number): number {
  const windowMs = node.fields['windowMs'] ?? fallback;
  const isWindow =
    Number.isInteger(windowMs) &&
    Number(windowMs) >= 0 &&
    Number(windowMs) <= MAX_WINDOW_MS;
  return isWindow
    ? (windowMs as number)
    : fail(pathOf(node, 'windowMs'), `0 to ${String(MAX_WINDOW_MS)} ms`);
}

/** Like `pick`, but an omitted field is `fallback`. */
export function pickOr<T extends string>(
  node: Node,
  name: string,
  options: { readonly allowed: readonly T[]; readonly fallback: T },
): T {
  return node.fields[name] === undefined
    ? options.fallback
    : pick(node, name, options.allowed);
}
