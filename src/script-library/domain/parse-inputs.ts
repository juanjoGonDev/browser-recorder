import type { DayValue } from '../../shared/domain/condition.ts';
import { failRecording as fail } from '../../shared/domain/recording-format-error.ts';
import {
  INPUT_NAME_PATTERN,
  MAX_DESCRIPTION_LENGTH,
  MAX_INPUTS,
  MAX_OPTIONS,
  MAX_STRING_INPUT_LENGTH,
  type InputDeclaration,
  type InputType,
} from '../../shared/domain/recording-inputs.ts';
import { nodeOf, readDateValue } from './parse-condition.ts';

type Fields = Readonly<Record<string, unknown>>;

/** One declaration being read: its fields and where it sits in the file. */
interface Entry {
  readonly fields: Fields;
  readonly field: string;
}

const TYPES: readonly InputType[] = ['string', 'number', 'boolean', 'date'];
const COMMON_FIELDS = ['name', 'type', 'description', 'isRequired', 'default'];
const TYPE_FIELDS: Readonly<Record<InputType, readonly string[]>> = {
  string: ['minLength', 'maxLength', 'options', 'isSensitive'],
  number: ['min', 'max', 'isInteger'],
  boolean: [],
  date: ['min', 'max'],
};
const NAME_RULE =
  'a name like "from" or "maxPrice": a lowercase letter, then up to 31 letters, digits or _';

function at(entry: Entry, name: string): string {
  return `${entry.field}.${name}`;
}

function entryOf(value: unknown, field: string): Entry {
  const isObject =
    typeof value === 'object' && value !== null && !Array.isArray(value);
  return isObject
    ? { fields: value as Fields, field }
    : fail(field, 'an object with a name, a type and isRequired');
}

function optionalBoolean(entry: Entry, name: string): void {
  const value = entry.fields[name];
  if (value !== undefined && typeof value !== 'boolean') {
    fail(at(entry, name), 'true or false');
  }
}

function optionalLength(entry: Entry, name: string): number | undefined {
  const value = entry.fields[name];
  const isLength =
    Number.isInteger(value) &&
    Number(value) >= 0 &&
    Number(value) <= MAX_STRING_INPUT_LENGTH;
  if (value === undefined || isLength) return value as number | undefined;
  return fail(
    at(entry, name),
    `a whole number from 0 to ${String(MAX_STRING_INPUT_LENGTH)}`,
  );
}

function optionalNumber(entry: Entry, name: string): number | undefined {
  const value = entry.fields[name];
  if (value === undefined) return undefined;
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : fail(at(entry, name), 'a finite number');
}

function checkOrder(
  entry: Entry,
  bounds: readonly [number | undefined, number | undefined],
  name: string,
): void {
  const [low, high] = bounds;
  if (low !== undefined && high !== undefined && low > high) {
    fail(at(entry, name), 'at least the minimum');
  }
}

function readOptions(entry: Entry): readonly string[] | undefined {
  const options = entry.fields['options'];
  if (options === undefined) return undefined;
  const isList =
    Array.isArray(options) &&
    options.length > 0 &&
    options.length <= MAX_OPTIONS &&
    new Set(options).size === options.length &&
    options.every(
      (option) =>
        typeof option === 'string' && option.length <= MAX_STRING_INPUT_LENGTH,
    );
  return isList
    ? (options as string[])
    : fail(
        at(entry, 'options'),
        `a list of 1 to ${String(MAX_OPTIONS)} different texts`,
      );
}

function checkSensitive(entry: Entry): void {
  optionalBoolean(entry, 'isSensitive');
  if (entry.fields['isSensitive'] !== true) return;
  if (entry.fields['isRequired'] !== true) {
    fail(at(entry, 'isRequired'), 'true for a sensitive input');
  }
  if (entry.fields['options'] !== undefined) {
    fail(at(entry, 'options'), 'absent from a sensitive input');
  }
}

function readStringInput(entry: Entry): void {
  const minLength = optionalLength(entry, 'minLength');
  const maxLength = optionalLength(entry, 'maxLength');
  checkOrder(entry, [minLength, maxLength], 'maxLength');
  const options = readOptions(entry);
  checkSensitive(entry);
  const value = entry.fields['default'];
  if (value === undefined) return;
  const isText =
    typeof value === 'string' &&
    value.length <= (maxLength ?? MAX_STRING_INPUT_LENGTH) &&
    value.length >= (minLength ?? 0) &&
    (options?.includes(value) ?? true);
  if (!isText)
    fail(at(entry, 'default'), 'a text within the bounds and options');
}

function readNumberInput(entry: Entry): void {
  const min = optionalNumber(entry, 'min');
  const max = optionalNumber(entry, 'max');
  checkOrder(entry, [min, max], 'max');
  optionalBoolean(entry, 'isInteger');
  const value = optionalNumber(entry, 'default');
  if (value === undefined) return;
  const isInside =
    value >= (min ?? value) &&
    value <= (max ?? value) &&
    (entry.fields['isInteger'] !== true || Number.isInteger(value));
  if (!isInside) fail(at(entry, 'default'), 'a number within the bounds');
}

function readBooleanInput(entry: Entry): void {
  const value = entry.fields['default'];
  if (value !== undefined && typeof value !== 'boolean') {
    fail(at(entry, 'default'), 'true or false');
  }
}

function optionalDay(entry: Entry, name: string): DayValue | undefined {
  const value = entry.fields[name];
  if (value === undefined) return undefined;
  const day = readDateValue(nodeOf(value, at(entry, name)));
  return day.kind === 'input'
    ? fail(at(entry, name), 'an absolute or a relative day')
    : day;
}

/** Days compare only when both are absolute or both relative: no clock. */
function isBefore(
  day: DayValue | undefined,
  other: DayValue | undefined,
): boolean {
  if (day?.kind === 'absolute' && other?.kind === 'absolute')
    return day.date < other.date;
  if (day?.kind === 'relative' && other?.kind === 'relative')
    return day.days < other.days;
  return false;
}

function readDateInput(entry: Entry): void {
  const min = optionalDay(entry, 'min');
  const max = optionalDay(entry, 'max');
  if (isBefore(max, min)) fail(at(entry, 'max'), 'on or after min');
  const value = optionalDay(entry, 'default');
  if (isBefore(value, min) || isBefore(max, value)) {
    fail(at(entry, 'default'), 'a day within min and max');
  }
}

const TYPE_READERS: Readonly<Record<InputType, (entry: Entry) => void>> = {
  string: readStringInput,
  number: readNumberInput,
  boolean: readBooleanInput,
  date: readDateInput,
};

function readType(entry: Entry): InputType {
  const type = TYPES.find((each) => each === entry.fields['type']);
  return type ?? fail(at(entry, 'type'), `one of ${TYPES.join(', ')}`);
}

function checkFields(entry: Entry, type: InputType): void {
  const known = new Set([...COMMON_FIELDS, ...TYPE_FIELDS[type]]);
  const unknown = Object.keys(entry.fields).find((name) => !known.has(name));
  if (unknown !== undefined)
    fail(at(entry, unknown), `absent from a ${type} input`);
}

function checkBase(entry: Entry): void {
  const { name, description, isRequired } = entry.fields;
  if (typeof name !== 'string' || !INPUT_NAME_PATTERN.test(name)) {
    fail(at(entry, 'name'), NAME_RULE);
  }
  const isDescription =
    description === undefined ||
    (typeof description === 'string' &&
      description.length <= MAX_DESCRIPTION_LENGTH);
  if (!isDescription) {
    fail(
      at(entry, 'description'),
      `a text of at most ${String(MAX_DESCRIPTION_LENGTH)} characters`,
    );
  }
  if (typeof isRequired !== 'boolean')
    fail(at(entry, 'isRequired'), 'true or false');
  const hasDefault = entry.fields['default'] !== undefined;
  if (isRequired === hasDefault) {
    fail(
      at(entry, 'default'),
      isRequired ? 'absent from a required input' : 'set for an optional input',
    );
  }
}

function readInput(value: unknown, field: string): InputDeclaration {
  const entry = entryOf(value, field);
  const type = readType(entry);
  checkFields(entry, type);
  checkBase(entry);
  TYPE_READERS[type](entry);
  return { ...entry.fields } as unknown as InputDeclaration;
}

/**
 * The inputs a recording declares, each checked to its last field. The
 * declarations are kept as written, so saving a recording keeps their bytes.
 */
export function parseInputs(value: unknown): readonly InputDeclaration[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_INPUTS) {
    return fail('inputs', `a list of at most ${String(MAX_INPUTS)} inputs`);
  }
  const inputs = (value as readonly unknown[]).map((each, index) =>
    readInput(each, `inputs[${String(index)}]`),
  );
  const names = new Set<string>();
  inputs.forEach((input, index) => {
    if (names.has(input.name)) {
      fail(
        `inputs[${String(index)}].name`,
        `different from the other inputs' names`,
      );
    }
    names.add(input.name);
  });
  return inputs;
}
