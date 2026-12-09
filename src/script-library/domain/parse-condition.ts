import {
  DATE_FORMATS,
  MAX_ATTRIBUTE_NAME_LENGTH,
  MAX_GROUP_SIZE,
  MAX_PATTERN_LENGTH,
  MAX_PREDICATE_DEPTH,
  MAX_RELATIVE_DAYS,
  MAX_VALUE_LENGTH,
  MAX_WINDOW_MS,
  type Condition,
  type DateFormat,
  type DateRange,
  type DateValue,
  type ElementState,
  type NumberComparison,
  type NumberValue,
  type Predicate,
  type PredicateKind,
  type TextOperator,
  type TextValue,
  type ValueSource,
  isCalendarDay,
  isSafePattern,
} from '../../shared/domain/condition.ts';
import type { Locator, Target } from '../../shared/domain/locator.ts';
import { failRecording as fail } from '../../shared/domain/recording-format-error.ts';
import { readInputName, readInputReference } from './parse-value-sources.ts';

/** An object read from the file and where it sits, for error messages. */
export interface Node {
  readonly fields: Readonly<Record<string, unknown>>;
  readonly field: string;
}

type Reader<T> = (node: Node, depth: number) => T;

const ELEMENT_STATES: readonly ElementState[] = [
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
const ATTRIBUTE_NAME = /^[A-Za-z_:][-A-Za-z0-9_:.]*$/u;

export function nodeOf(value: unknown, field: string): Node {
  const isObject =
    typeof value === 'object' && value !== null && !Array.isArray(value);
  return isObject
    ? { fields: value as Node['fields'], field }
    : fail(field, 'an object');
}

const INDEX = /^\d+$/u;

function pathOf(node: Node, name: string): string {
  return INDEX.test(name) ? `${node.field}[${name}]` : `${node.field}.${name}`;
}

function itemsOf(list: readonly unknown[], field: string): Node {
  return { fields: Object.fromEntries(list.entries()), field };
}

function child(node: Node, name: string): Node {
  return nodeOf(node.fields[name], pathOf(node, name));
}

function pick<T extends string>(
  node: Node,
  name: string,
  allowed: readonly T[],
): T {
  const value = node.fields[name];
  return allowed.some((option) => option === value)
    ? (value as T)
    : fail(pathOf(node, name), `one of ${allowed.join(', ')}`);
}

function text(node: Node, name: string, maxLength: number): string {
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

function readTarget(node: Node): Target {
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

function readTextValue(node: Node): TextValue {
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

function readRange(node: Node): DateRange {
  const kind = pick(node, 'kind', RANGE_KINDS);
  if (kind !== 'between') {
    return { kind, date: readDateValue(child(node, 'date')) };
  }
  const from = readDateValue(child(node, 'from'));
  const to = readDateValue(child(node, 'to'));
  const isReversed =
    from.kind === 'absolute' && to.kind === 'absolute' && to.date < from.date;
  return isReversed
    ? fail(pathOf(node, 'to'), 'on or after from')
    : { kind, from, to };
}

function readSource(node: Node): ValueSource {
  const kind = pick(node, 'kind', SOURCE_KINDS);
  if (kind !== 'attribute') return { kind };
  const name = text(node, 'name', MAX_ATTRIBUTE_NAME_LENGTH);
  return ATTRIBUTE_NAME.test(name)
    ? { kind, name }
    : fail(pathOf(node, 'name'), 'an attribute name');
}

function readFormats(node: Node): readonly DateFormat[] {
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

function readTextMatch(node: Node) {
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

function readComparison(node: Node) {
  return {
    comparison: pick(node, 'comparison', COMPARISONS),
    value: readNumberValue(child(node, 'value')),
  };
}

function readElement(node: Node) {
  return {
    target: readTarget(child(node, 'target')),
    source: readSource(child(node, 'source')),
  };
}

function readGroup(node: Node, depth: number): readonly Predicate[] {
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
  return list.map((_item, index) =>
    readPredicate(child(items, String(index)), depth),
  );
}

const PREDICATE_READERS: { readonly [K in PredicateKind]: Reader<Predicate> } =
  {
    element: (node) => ({
      kind: 'element',
      target: readTarget(child(node, 'target')),
      state: pick(node, 'state', ELEMENT_STATES),
    }),
    text: (node) => ({
      kind: 'text',
      ...readElement(node),
      ...readTextMatch(node),
    }),
    url: (node) => ({ kind: 'url', ...readTextMatch(node) }),
    count: (node) => ({
      kind: 'count',
      target: readTarget(child(node, 'target')),
      ...readComparison(node),
    }),
    number: (node) => ({
      kind: 'number',
      ...readElement(node),
      ...readComparison(node),
    }),
    date: (node) => ({
      kind: 'date',
      ...readElement(node),
      formats: readFormats(node),
      range: readRange(child(node, 'range')),
    }),
    'input-is-true': (node) => ({
      kind: 'input-is-true',
      name: readInputName(node.fields['name'], pathOf(node, 'name')),
    }),
    not: (node, depth) => ({
      kind: 'not',
      predicate: readPredicate(child(node, 'predicate'), depth),
    }),
    all: (node, depth) => ({ kind: 'all', predicates: readGroup(node, depth) }),
    any: (node, depth) => ({ kind: 'any', predicates: readGroup(node, depth) }),
  };

const GROUP_KINDS: ReadonlySet<PredicateKind> = new Set(['not', 'all', 'any']);

function readPredicate(node: Node, depth: number): Predicate {
  const kinds = Object.keys(PREDICATE_READERS) as PredicateKind[];
  const kind = pick(node, 'kind', kinds);
  if (GROUP_KINDS.has(kind) && depth >= MAX_PREDICATE_DEPTH) {
    return fail(
      node.field,
      `a predicate nested at most ${String(MAX_PREDICATE_DEPTH)} deep`,
    );
  }
  return PREDICATE_READERS[kind](node, depth + 1);
}

/**
 * A condition validated to its last field. Every compared value is a
 * reference with a `kind`, so a later kind can be added without breaking a
 * stored file.
 */
export function parseCondition(value: unknown, field: string): Condition {
  const node = nodeOf(value, field);
  const windowMs = node.fields['windowMs'];
  const isWindow =
    Number.isInteger(windowMs) &&
    Number(windowMs) >= 0 &&
    Number(windowMs) <= MAX_WINDOW_MS;
  if (!isWindow) {
    return fail(pathOf(node, 'windowMs'), `0 to ${String(MAX_WINDOW_MS)} ms`);
  }
  const predicate = readPredicate(child(node, 'predicate'), 0);
  return { predicate, windowMs: windowMs as number };
}
