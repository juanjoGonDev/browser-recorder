import {
  DATE_FORMATS,
  type DateRange,
  type DateValue,
  type InputReference,
  type NumberValue,
  type Predicate,
  type TextValue,
} from '../../shared/domain/condition.ts';
import { failRecording as fail } from '../../shared/domain/recording-format-error.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import {
  ACCEPTED_TYPES,
  INPUT_NAME_PATTERN,
  findInput,
  isSensitiveInput,
  type FillValue,
  type InputDeclaration,
  type InputSource,
  type MonthLanguage,
  type ReferenceSlot,
  type TemplateSource,
  type UrlValue,
} from '../../shared/domain/recording-inputs.ts';
import {
  originOfTemplate,
  parseTemplate,
  placeholdersOf,
} from '../../shared/domain/text-template.ts';

type Fields = Readonly<Record<string, unknown>>;

/** One use of an input and where the file holds it. */
interface Reference {
  readonly field: string;
  readonly name: string;
  readonly slot: ReferenceSlot;
  readonly hasFormat: boolean;
}

const LANGUAGES: readonly MonthLanguage[] = ['en', 'es'];
const SOURCE_FIELDS = new Set(['kind', 'name', 'format', 'language']);
const ORIGIN_RULE =
  'a template that writes out its scheme, host and port before the first placeholder, like https://host/path?q={q}';

function fieldsOf(value: unknown, field: string, expected: string): Fields {
  const isObject =
    typeof value === 'object' && value !== null && !Array.isArray(value);
  return isObject ? (value as Fields) : fail(field, expected);
}

export function readInputName(value: unknown, field: string): string {
  return typeof value === 'string' && INPUT_NAME_PATTERN.test(value)
    ? value
    : fail(field, 'the name of an input');
}

export function readInputReference(
  fields: Fields,
  field: string,
): InputReference {
  return {
    kind: 'input',
    name: readInputName(fields['name'], `${field}.name`),
  };
}

function readTemplate(fields: Fields, field: string): TemplateSource {
  const text = fields['text'];
  if (typeof text !== 'string') return fail(`${field}.text`, 'a text');
  const parsed = parseTemplate(text);
  return parsed.kind === 'parsed'
    ? { kind: 'template', text }
    : fail(`${field}.text`, `a template, but ${parsed.reason}`);
}

function readInputSource(fields: Fields, field: string): InputSource {
  const extra = Object.keys(fields).find((name) => !SOURCE_FIELDS.has(name));
  if (extra !== undefined)
    fail(`${field}.${extra}`, 'absent from an input value');
  const { format, language } = fields;
  if (format !== undefined && !DATE_FORMATS.some((each) => each === format)) {
    fail(`${field}.format`, `one of ${DATE_FORMATS.join(', ')}`);
  }
  if (language !== undefined && !LANGUAGES.some((each) => each === language)) {
    fail(`${field}.language`, `one of ${LANGUAGES.join(', ')}`);
  }
  return { ...readInputReference(fields, field), ...fields };
}

/** What a fill types: recorded text, a whole input or a template. */
export function readFillValue(value: unknown, field: string): FillValue {
  if (typeof value === 'string') return value;
  const fields = fieldsOf(value, field, 'a text, an input or a template');
  if (fields['kind'] === 'template') return readTemplate(fields, field);
  if (fields['kind'] === 'input') return readInputSource(fields, field);
  return fail(`${field}.kind`, 'input or template');
}

/** Where a goto goes: a recorded URL or a template with a literal origin. */
export function readUrlValue(value: unknown, field: string): UrlValue {
  if (typeof value === 'string') return value;
  const fields = fieldsOf(value, field, 'a URL or a template');
  if (fields['kind'] !== 'template') return fail(`${field}.kind`, 'template');
  const template = readTemplate(fields, field);
  return originOfTemplate(template.text) === null
    ? fail(`${field}.text`, ORIGIN_RULE)
    : template;
}

function templateReferences(
  text: string,
  field: string,
  slot: ReferenceSlot,
): Reference[] {
  const parsed = parseTemplate(text);
  const placeholders =
    parsed.kind === 'parsed' ? placeholdersOf(parsed.parts) : [];
  return placeholders.map(({ name, format }) => ({
    field,
    name,
    slot,
    hasFormat: format !== undefined,
  }));
}

function valueReference(
  value: TextValue | NumberValue | DateValue,
  field: string,
  slot: ReferenceSlot,
): Reference[] {
  if (value.kind !== 'input') return [];
  return [{ field: `${field}.name`, name: value.name, slot, hasFormat: false }];
}

function rangeReferences(range: DateRange, field: string): Reference[] {
  if (range.kind !== 'between')
    return valueReference(range.date, `${field}.date`, 'date');
  return [
    ...valueReference(range.from, `${field}.from`, 'date'),
    ...valueReference(range.to, `${field}.to`, 'date'),
  ];
}

type PredicateOf<K extends Predicate['kind']> = Extract<Predicate, { kind: K }>;
type PredicateWalkers = {
  readonly [K in Predicate['kind']]: (
    predicate: PredicateOf<K>,
    field: string,
  ) => Reference[];
};

function textReferences(
  predicate: PredicateOf<'text'> | PredicateOf<'url'>,
  field: string,
): Reference[] {
  // A supplied value is data, never a pattern that could backtrack.
  if (predicate.operator === 'matches' && predicate.value.kind === 'input') {
    fail(`${field}.value.kind`, 'literal for matches');
  }
  return valueReference(predicate.value, `${field}.value`, 'text');
}

const PREDICATE_WALKERS: PredicateWalkers = {
  element: () => [],
  text: textReferences,
  url: textReferences,
  count: (p, field) => valueReference(p.value, `${field}.value`, 'number'),
  number: (p, field) => valueReference(p.value, `${field}.value`, 'number'),
  date: (p, field) => rangeReferences(p.range, `${field}.range`),
  result: (p, field) => valueReference(p.value, `${field}.value`, 'number'),
  'input-is-true': (p, field) => [
    { field: `${field}.name`, name: p.name, slot: 'boolean', hasFormat: false },
  ],
  // A candidate check has the shapes of a predicate, minus the target no walker reads.
  some: (p, field) =>
    predicateReferences(p.where as unknown as Predicate, `${field}.where`),
  not: (p, field) => predicateReferences(p.predicate, `${field}.predicate`),
  all: (p, field) => groupReferences(p.predicates, field),
  any: (p, field) => groupReferences(p.predicates, field),
};

function groupReferences(
  predicates: readonly Predicate[],
  field: string,
): Reference[] {
  return predicates.flatMap((each, index) =>
    predicateReferences(each, `${field}.predicates[${String(index)}]`),
  );
}

function predicateReferences(predicate: Predicate, field: string): Reference[] {
  const walk = PREDICATE_WALKERS[predicate.kind] as (
    value: Predicate,
    field: string,
  ) => Reference[];
  return walk(predicate, field);
}

function fillReferences(value: FillValue, field: string): Reference[] {
  if (typeof value === 'string') return [];
  if (value.kind === 'template')
    return templateReferences(value.text, `${field}.text`, 'template');
  return [
    {
      field: `${field}.name`,
      name: value.name,
      slot: 'fill',
      hasFormat: value.format !== undefined,
    },
  ];
}

function pickReferences(
  event: Extract<RecordingEvent, { kind: 'pick-first' }>,
  field: string,
): Reference[] {
  const where = event.where as unknown as Predicate;
  return [
    ...predicateReferences(where, `${field}.where`),
    ...(event.action.kind === 'fill'
      ? fillReferences(event.action.value, `${field}.action.value`)
      : []),
  ];
}

function repeatReferences(
  event: Extract<RecordingEvent, { kind: 'repeat' }>,
  field: string,
): Reference[] {
  return [
    ...predicateReferences(event.until.predicate, `${field}.until.predicate`),
    ...stepReferences(event.body, `${field}.body`),
  ];
}

function eventReferences(event: RecordingEvent, field: string): Reference[] {
  if (event.kind === 'fill')
    return fillReferences(event.value, `${field}.value`);
  if (event.kind === 'goto' && typeof event.url !== 'string') {
    return templateReferences(event.url.text, `${field}.url.text`, 'url');
  }
  if (event.kind === 'pick-first') return pickReferences(event, field);
  if (event.kind === 'repeat') return repeatReferences(event, field);
  if (event.kind !== 'if') return [];
  return [
    ...predicateReferences(
      event.condition.predicate,
      `${field}.condition.predicate`,
    ),
    ...stepReferences(event.then, `${field}.then`),
    ...stepReferences(event.else, `${field}.else`),
  ];
}

function stepReferences(
  events: readonly RecordingEvent[],
  field: string,
): Reference[] {
  return events.flatMap((event, index) =>
    eventReferences(event, `${field}[${String(index)}]`),
  );
}

function checkReference(
  reference: Reference,
  inputs: readonly InputDeclaration[],
): void {
  const { field, name, slot } = reference;
  const input = findInput(inputs, name);
  if (input === undefined)
    return fail(field, `a declared input, not "${name}"`);
  const accepted = ACCEPTED_TYPES[slot];
  if (!accepted.includes(input.type)) {
    fail(
      field,
      `a ${accepted.join(' or ')} input, but "${name}" is a ${input.type} input`,
    );
  }
  if (reference.hasFormat && input.type !== 'date') {
    fail(
      field,
      `a date input to take a format, but "${name}" is a ${input.type} input`,
    );
  }
  if (slot === 'url' && isSensitiveInput(input)) {
    fail(field, `free of sensitive inputs, but "${name}" is sensitive`);
  }
}

/**
 * Every use of an input, at any depth, names a declared input of a type its
 * place accepts. A URL never carries a sensitive input.
 */
export function checkReferences(
  events: readonly RecordingEvent[],
  inputs: readonly InputDeclaration[],
): void {
  for (const reference of stepReferences(events, 'events')) {
    checkReference(reference, inputs);
  }
}
