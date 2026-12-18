import {
  formatWholeNumber,
  parseWholeNumber,
} from '../../shared/domain/condition.ts';
import {
  INPUT_NAME_PATTERN,
  MAX_DESCRIPTION_LENGTH,
  MAX_OPTIONS,
  MAX_STRING_INPUT_LENGTH,
  type InputDeclaration,
  type InputType,
} from '../../shared/domain/recording-inputs.ts';
import { dayText, readDay } from './day-text.ts';
import { defaultText } from './describe-input.ts';
import type { Checked } from './editor-input.ts';
import type { FieldSpec, ValuesForm } from './values-form-types.ts';
import { startForm } from './values-form.ts';

type Values = ValuesForm['values'];

const TYPES: readonly InputType[] = ['string', 'number', 'boolean', 'date'];
const YES_NO = ['yes', 'no'];
const NO_YES = ['no', 'yes'];
const BOOLEANS = ['true', 'false'];
const NAME_RULE = 'a lowercase letter, then up to 31 letters, digits or _';
const OPTION_SEPARATOR = ',';

class FormError extends Error {}

function refuse(field: string, rule: string): never {
  throw new FormError(`${field}: ${rule}.`);
}

function text(label: string, id: string): FieldSpec {
  return { id, label, kind: 'text' };
}

function choice(label: string, id: string, options: readonly string[]) {
  return { id, label, kind: 'choice', options } satisfies FieldSpec;
}

/** A blank form: a required text input. */
export function blankInputForm(): ValuesForm {
  return startForm({
    name: '',
    type: 'string',
    required: 'yes',
    isSensitive: 'no',
    isInteger: 'no',
    default: '',
    min: '',
    max: '',
    minLength: '',
    maxLength: '',
    options: '',
    description: '',
  });
}

const BOUND_ROWS: Readonly<Record<InputType, readonly FieldSpec[]>> = {
  string: [text('Min length', 'minLength'), text('Max length', 'maxLength')],
  number: [
    text('Min', 'min'),
    text('Max', 'max'),
    choice('Integer', 'isInteger', NO_YES),
  ],
  date: [text('Min', 'min'), text('Max', 'max')],
  boolean: [],
};

function isSensitiveText(values: Values): boolean {
  return values['type'] === 'string' && values['isSensitive'] === 'yes';
}

/** A sensitive input is required, so it has no default and no options. */
function requirementRows(values: Values): readonly FieldSpec[] {
  const type = values['type'];
  if (isSensitiveText(values)) return [];
  const fallback =
    type === 'boolean'
      ? choice('Default', 'default', BOOLEANS)
      : text('Default', 'default');
  return [
    choice('Required', 'required', YES_NO),
    ...(values['required'] === 'yes' ? [] : [fallback]),
  ];
}

/** The rows an input form shows for its values; the type decides most. */
export function inputRows(values: Values): readonly FieldSpec[] {
  const type = TYPES.find((each) => each === values['type']) ?? 'string';
  const isString = type === 'string';
  return [
    text('Name', 'name'),
    choice('Type', 'type', TYPES),
    ...(isString ? [choice('Sensitive', 'isSensitive', NO_YES)] : []),
    ...requirementRows(values),
    ...BOUND_ROWS[type],
    ...(isString && !isSensitiveText(values)
      ? [text('Options', 'options')]
      : []),
    text('Description', 'description'),
  ];
}

function whole(
  value: string,
  field: string,
  limits: { readonly min?: number; readonly max: number },
): number | undefined {
  if (value.trim() === '') return undefined;
  const number = parseWholeNumber(value);
  const isWhole = Number.isInteger(number);
  if (!isWhole || number < (limits.min ?? 0) || number > limits.max) {
    refuse(field, `a whole number from 0 to ${String(limits.max)}`);
  }
  return number;
}

function number(value: string, field: string): number | undefined {
  if (value.trim() === '') return undefined;
  const parsed = parseWholeNumber(value);
  return Number.isNaN(parsed)
    ? refuse(field, 'type a number, such as 2 or 1.5')
    : parsed;
}

function day(value: string, field: string) {
  if (value.trim() === '') return undefined;
  return (
    readDay(value) ?? refuse(field, 'type a day as yyyy-MM-dd, today, +N or -N')
  );
}

function optionsOf(value: string): string[] | undefined {
  if (value.trim() === '') return undefined;
  const options = value.split(OPTION_SEPARATOR).map((each) => each.trim());
  const isList =
    options.length <= MAX_OPTIONS &&
    new Set(options).size === options.length &&
    options.every((each) => each !== '');
  return isList
    ? options
    : refuse(
        'Options',
        `a list of 1 to ${String(MAX_OPTIONS)} different texts separated by commas`,
      );
}

function present<T>(key: string, value: T | undefined): Record<string, T> {
  return value === undefined ? {} : { [key]: value };
}

function defaultOf(type: InputType, value: string): unknown {
  if (type === 'string') return value;
  if (type === 'boolean') return value === 'true';
  const parsed =
    type === 'number' ? number(value, 'Default') : day(value, 'Default');
  return (
    parsed ?? refuse('Default', 'type a default, or make the input required')
  );
}

function boundsOf(type: InputType, values: Values, isSensitive: boolean) {
  const get = (id: string): string => values[id] ?? '';
  if (type === 'string') {
    return {
      ...present(
        'minLength',
        whole(get('minLength'), 'Min length', { max: MAX_STRING_INPUT_LENGTH }),
      ),
      ...present(
        'maxLength',
        whole(get('maxLength'), 'Max length', { max: MAX_STRING_INPUT_LENGTH }),
      ),
      ...present(
        'options',
        isSensitive ? undefined : optionsOf(get('options')),
      ),
      ...(isSensitive ? { isSensitive: true } : {}),
    };
  }
  if (type === 'number') {
    return {
      ...present('min', number(get('min'), 'Min')),
      ...present('max', number(get('max'), 'Max')),
      ...(get('isInteger') === 'yes' ? { isInteger: true } : {}),
    };
  }
  if (type === 'boolean') return {};
  return {
    ...present('min', day(get('min'), 'Min')),
    ...present('max', day(get('max'), 'Max')),
  };
}

function read(values: Values): InputDeclaration {
  const get = (id: string): string => values[id] ?? '';
  const name = get('name').trim();
  if (!INPUT_NAME_PATTERN.test(name)) refuse('Name', NAME_RULE);
  const description = get('description');
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    refuse(
      'Description',
      `at most ${String(MAX_DESCRIPTION_LENGTH)} characters`,
    );
  }
  const type = TYPES.find((each) => each === get('type')) ?? 'string';
  const isSensitive = type === 'string' && get('isSensitive') === 'yes';
  const isRequired = isSensitive || get('required') === 'yes';
  return {
    name,
    type,
    ...present('description', description === '' ? undefined : description),
    isRequired,
    ...(isRequired ? {} : { default: defaultOf(type, get('default')) }),
    ...boundsOf(type, values, isSensitive),
  } as InputDeclaration;
}

/** The declaration a form describes, or the first reason it is not one. */
export function buildInput(values: Values): Checked<InputDeclaration> {
  try {
    return { isValid: true, value: read(values) };
  } catch (error) {
    if (!(error instanceof FormError)) throw error;
    return { isValid: false, message: error.message };
  }
}

function dayOrBlank(day: InputDeclaration['default']): string {
  return typeof day === 'object' ? dayText(day) : '';
}

function boundText(input: InputDeclaration, id: 'min' | 'max'): string {
  if (input.type === 'number') return numberText(input[id]);
  return input.type === 'date' ? dayOrBlank(input[id]) : '';
}

function numberText(value: number | undefined): string {
  return value === undefined ? '' : formatWholeNumber(value);
}

function defaultFormText(input: InputDeclaration): string {
  return input.type === 'number'
    ? numberText(input.default)
    : defaultText(input);
}

/** The values only a text input has. */
function stringValues(input: InputDeclaration): Record<string, string> {
  if (input.type !== 'string') return {};
  return {
    isSensitive: input.isSensitive === true ? 'yes' : 'no',
    minLength: numberText(input.minLength),
    maxLength: numberText(input.maxLength),
    options: input.options?.join(`${OPTION_SEPARATOR} `) ?? '',
  };
}

/** The form of a declaration, to edit it. */
export function inputFormOf(input: InputDeclaration): ValuesForm {
  const isInteger = input.type === 'number' && input.isInteger === true;
  return startForm({
    ...blankInputForm().values,
    name: input.name,
    type: input.type,
    required: input.isRequired ? 'yes' : 'no',
    default: defaultFormText(input),
    min: boundText(input, 'min'),
    max: boundText(input, 'max'),
    description: input.description ?? '',
    isInteger: isInteger ? 'yes' : 'no',
    ...stringValues(input),
  });
}
