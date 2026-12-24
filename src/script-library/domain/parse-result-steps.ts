import {
  DEFAULT_WINDOW_MS,
  type Condition,
  type Predicate,
  MAX_ATTRIBUTE_NAME_LENGTH,
  isAttributeName,
  isSafePattern,
} from '../../shared/domain/condition.ts';
import { failRecording as fail } from '../../shared/domain/recording-format-error.ts';
import {
  flattenSteps,
  resultSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import {
  DECIMAL_MARKS,
  EXTRACT_SOURCE_KINDS,
  GROUP_MARKS,
  MAX_CURRENCY_SYMBOLS,
  MAX_GROUP_INDEX,
  MAX_LIST_ITEMS,
  MAX_RESULTS,
  MAX_TRANSFORMS,
  RESULT_TYPES,
  TRANSFORM_KINDS,
  type ExtractSource,
  type ResultType,
  type Transform,
} from '../../shared/domain/result-step.ts';
import { parseCondition } from './parse-condition.ts';
import { readResultName } from './parse-result-name.ts';
import {
  child,
  itemsOf,
  nodeOf,
  pathOf,
  pick,
  pickOr,
  readFormats,
  readTarget,
  readWindow,
  text,
  type Node,
} from './parse-leaves.ts';

type ExtractStep = Extract<RecordingEvent, { kind: 'extract' }>;
type AssertStep = Extract<RecordingEvent, { kind: 'assert' }>;
type Fields = Readonly<Record<string, unknown>>;

const CURRENCY = /^[A-Z]{3}$/u;
const SYMBOL_MAX_LENGTH = 4;
const TYPE_OF_TRANSFORM: Readonly<Record<string, ResultType>> = {
  number: 'number',
  money: 'money',
  boolean: 'boolean',
  date: 'date',
};

function readSource(node: Node): ExtractSource {
  const kind = pick(node, 'kind', EXTRACT_SOURCE_KINDS);
  if (kind !== 'attribute') return { kind };
  const name = text(node, 'name', MAX_ATTRIBUTE_NAME_LENGTH);
  return isAttributeName(name)
    ? { kind, name }
    : fail(pathOf(node, 'name'), 'an attribute name');
}

function readMultiple(node: Node): ExtractStep['multiple'] {
  const value = node.fields['multiple'];
  if (value === null) return null;
  const list = nodeOf(value, pathOf(node, 'multiple'));
  const maxItems = list.fields['maxItems'];
  const isCount =
    Number.isInteger(maxItems) &&
    Number(maxItems) >= 1 &&
    Number(maxItems) <= MAX_LIST_ITEMS;
  return isCount
    ? { maxItems: maxItems as number }
    : fail(pathOf(list, 'maxItems'), `1 to ${String(MAX_LIST_ITEMS)} items`);
}

function readLocale(node: Node): {
  readonly decimal: (typeof DECIMAL_MARKS)[number];
  readonly group: (typeof GROUP_MARKS)[number];
} {
  const decimal = pick(node, 'decimal', DECIMAL_MARKS);
  const group = pick(node, 'group', GROUP_MARKS);
  return group === decimal
    ? fail(pathOf(node, 'group'), 'different from the decimal mark')
    : { decimal, group };
}

function readSymbols(node: Node): Readonly<Record<string, string>> {
  const value = node.fields['symbols'];
  const symbols = nodeOf(value, pathOf(node, 'symbols'));
  const entries = Object.entries(symbols.fields);
  const isValid =
    entries.length <= MAX_CURRENCY_SYMBOLS &&
    entries.every(
      ([symbol, code]) =>
        symbol.length >= 1 &&
        symbol.length <= SYMBOL_MAX_LENGTH &&
        typeof code === 'string' &&
        CURRENCY.test(code),
    );
  return isValid
    ? (value as Record<string, string>)
    : fail(
        pathOf(node, 'symbols'),
        'a few currency symbols mapped to ISO codes',
      );
}

function readMoney(node: Node): Transform {
  const currency = node.fields['currency'];
  if (
    currency !== undefined &&
    !(typeof currency === 'string' && CURRENCY.test(currency))
  ) {
    fail(pathOf(node, 'currency'), 'an ISO 4217 code such as EUR');
  }
  return {
    kind: 'money',
    ...readLocale(node),
    ...(currency === undefined ? {} : { currency }),
    ...(node.fields['symbols'] === undefined
      ? {}
      : { symbols: readSymbols(node) }),
  };
}

function readMatch(node: Node): Transform {
  const pattern = text(node, 'pattern', Number.MAX_SAFE_INTEGER);
  if (!isSafePattern(pattern)) {
    fail(pathOf(node, 'pattern'), 'a short, safe regular expression');
  }
  const group = node.fields['group'];
  const isGroup =
    Number.isInteger(group) &&
    Number(group) >= 0 &&
    Number(group) <= MAX_GROUP_INDEX;
  return isGroup
    ? { kind: 'match', pattern, group: group as number }
    : fail(
        pathOf(node, 'group'),
        `a group from 0 to ${String(MAX_GROUP_INDEX)}`,
      );
}

function readTransform(node: Node): Transform {
  const kind = pick(node, 'kind', TRANSFORM_KINDS);
  switch (kind) {
    case 'match':
      return readMatch(node);
    case 'number':
      return { kind, ...readLocale(node) };
    case 'money':
      return readMoney(node);
    case 'date':
      return { kind, formats: readFormats(node) };
    case 'trim':
    case 'collapse-whitespace':
    case 'lowercase':
    case 'boolean':
      return { kind };
  }
}

function readTransforms(node: Node): readonly Transform[] {
  const list = node.fields['transforms'];
  const field = pathOf(node, 'transforms');
  if (!Array.isArray(list) || list.length > MAX_TRANSFORMS) {
    return fail(
      field,
      `a list of at most ${String(MAX_TRANSFORMS)} transforms`,
    );
  }
  const items = itemsOf(list, field);
  return list.map((_each, index) => readTransform(child(items, String(index))));
}

function expectedType(
  source: ExtractSource,
  transforms: readonly Transform[],
  field: string,
): ResultType {
  if (source.kind === 'count') return 'number';
  if (source.kind === 'exists') return 'boolean';
  const typed = transforms.findIndex((each) => each.kind in TYPE_OF_TRANSFORM);
  if (typed < 0) return 'string';
  if (typed !== transforms.length - 1) {
    fail(field, 'produced by the last transform');
  }
  return TYPE_OF_TRANSFORM[transforms[typed]?.kind ?? ''] ?? 'string';
}

function checkType(
  node: Node,
  shape: {
    readonly type: ResultType;
    readonly source: ExtractSource;
    readonly transforms: readonly Transform[];
  },
): void {
  const field = pathOf(node, 'type');
  const { type, source, transforms } = shape;
  const isFixedSource = source.kind === 'count' || source.kind === 'exists';
  if (isFixedSource && transforms.length > 0) {
    fail(pathOf(node, 'transforms'), `empty for a ${source.kind} source`);
  }
  const expected = expectedType(source, transforms, field);
  if (expected !== type) fail(field, `${expected}, as the transforms produce`);
}

/** An `extract` step read to its last field; omitted limits take defaults. */
export function readExtract(fields: Fields, field: string): ExtractStep {
  const node = nodeOf(fields, field);
  const source = readSource(child(node, 'source'));
  const transforms = readTransforms(node);
  const type = pick(node, 'type', RESULT_TYPES);
  checkType(node, { type, source, transforms });
  const isRequired = fields['isRequired'] ?? true;
  if (typeof isRequired !== 'boolean') {
    fail(pathOf(node, 'isRequired'), 'true or false');
  }
  return {
    ...(fields as unknown as ExtractStep),
    name: readResultName(node),
    target: readTarget(child(node, 'target')),
    source,
    multiple: readMultiple(node),
    transforms,
    type,
    isRequired,
    windowMs: readWindow(node, DEFAULT_WINDOW_MS),
  };
}

/** An `assert` step read to its last field. */
export function readAssert(fields: Fields, field: string): AssertStep {
  const node = nodeOf(fields, field);
  return {
    ...(fields as unknown as AssertStep),
    name: readResultName(node),
    condition: parseCondition(fields['condition'], pathOf(node, 'condition')),
    onFalse: pickOr(node, 'onFalse', {
      allowed: ['continue', 'stop'],
      fallback: 'continue',
    }),
  };
}

/** Result names are unique across the whole tree: one stable key each. */
export function checkResultNames(events: readonly RecordingEvent[]): void {
  const seen = new Set<string>();
  const steps = resultSteps(events);
  if (steps.length > MAX_RESULTS) {
    fail('events', `at most ${String(MAX_RESULTS)} result steps`);
  }
  for (const step of steps) {
    if (seen.has(step.name)) {
      fail('events', `result names that are unique; ${step.name} repeats`);
    }
    seen.add(step.name);
  }
}

function leavesOf(predicate: Predicate): readonly Predicate[] {
  if (predicate.kind === 'not') return leavesOf(predicate.predicate);
  if (predicate.kind === 'all' || predicate.kind === 'any') {
    return predicate.predicates.flatMap(leavesOf);
  }
  return [predicate];
}

function conditionsOf(step: RecordingEvent): readonly Condition[] {
  if (step.kind === 'if' || step.kind === 'assert') return [step.condition];
  if (step.kind !== 'repeat') return [];
  return step.retryWhen === undefined
    ? [step.until]
    : [step.until, step.retryWhen];
}

function checkSubject(
  name: string,
  numbers: ReadonlyMap<string, boolean>,
): void {
  const isList = numbers.get(name);
  if (isList === undefined) {
    fail(
      'events',
      `a result reference to an earlier number result; ${name} is not one`,
    );
  }
  if (isList)
    fail(
      'events',
      `a result reference to a single value, not the list ${name}`,
    );
}

function subjectsOf(step: RecordingEvent): readonly string[] {
  return conditionsOf(step)
    .flatMap((condition) => leavesOf(condition.predicate))
    .flatMap((leaf) => (leaf.kind === 'result' ? [leaf.name] : []));
}

/** A comparison reads a number or money result that ran earlier and is not a list. */
export function checkResultReferences(events: readonly RecordingEvent[]): void {
  const numbers = new Map<string, boolean>();
  for (const step of flattenSteps(events)) {
    for (const name of subjectsOf(step)) checkSubject(name, numbers);
    if (step.kind !== 'extract') continue;
    if (step.type !== 'number' && step.type !== 'money') continue;
    numbers.set(step.name, step.multiple !== null);
  }
}
