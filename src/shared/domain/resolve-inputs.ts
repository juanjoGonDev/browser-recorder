import { readDayText, resolveDay } from './calendar-day.ts';
import type { DayValue } from './condition.ts';
import {
  INPUT_NAME_PATTERN,
  MAX_INPUTS_JSON_BYTES,
  MAX_STRING_INPUT_LENGTH,
  type InputDeclaration,
  type InputValue,
  type InputValues,
} from './recording-inputs.ts';

export interface InputIssue {
  readonly name: string;
  readonly message: string;
}

export type InputResolution =
  | { readonly kind: 'resolved'; readonly values: InputValues }
  | { readonly kind: 'invalid'; readonly issues: readonly InputIssue[] };

type Of<T extends InputDeclaration['type']> = Extract<
  InputDeclaration,
  { type: T }
>;

/** A value of the input's type, or what it must be instead. */
type Checked =
  | { readonly isValid: true; readonly value: InputValue }
  | { readonly isValid: false; readonly problem: string };

const NUMBER_TEXT = /^-?\d+(\.\d+)?$/u;
const DAY_RULE = 'must be a day written yyyy-MM-dd, today, +N or -N';

function valid(value: InputValue): Checked {
  return { isValid: true, value };
}

function invalid(problem: string): Checked {
  return { isValid: false, problem };
}

function toNumber(raw: unknown): Checked {
  if (typeof raw === 'number' && Number.isFinite(raw)) return valid(raw);
  const isText = typeof raw === 'string' && NUMBER_TEXT.test(raw);
  // 400 digits pass the pattern and convert to Infinity.
  const number = isText ? Number(raw) : Number.NaN;
  return Number.isFinite(number) ? valid(number) : invalid('must be a number');
}

function toBoolean(raw: unknown): Checked {
  if (typeof raw === 'boolean') return valid(raw);
  if (raw === 'true' || raw === 'false') return valid(raw === 'true');
  return invalid('must be true or false');
}

function toDay(raw: unknown, today: string): Checked {
  const day = typeof raw === 'string' ? readDayText(raw, today) : null;
  return day === null ? invalid(DAY_RULE) : valid(day);
}

function checkString(input: Of<'string'>, value: string): string | null {
  const maxLength = input.maxLength ?? MAX_STRING_INPUT_LENGTH;
  if (value.length > maxLength) {
    return `must be at most ${String(maxLength)} characters`;
  }
  if (value.length < (input.minLength ?? 0)) {
    return `must be at least ${String(input.minLength)} characters`;
  }
  const options = input.options ?? [value];
  if (options.includes(value)) return null;
  return `must be one of ${options.map((option) => `"${option}"`).join(', ')}`;
}

function checkNumber(input: Of<'number'>, value: number): string | null {
  if (input.isInteger === true && !Number.isInteger(value)) {
    return 'must be a whole number';
  }
  if (input.min !== undefined && value < input.min) {
    return `must be at least ${String(input.min)}`;
  }
  if (input.max !== undefined && value > input.max) {
    return `must be at most ${String(input.max)}`;
  }
  return null;
}

// null: no bound; undefined: a bound outside years 0000-9999.
function dayBound(bound: DayValue | undefined, today: string) {
  return bound === undefined ? null : (resolveDay(bound, today) ?? undefined);
}

function checkDay(
  input: Of<'date'>,
  day: string,
  today: string,
): string | null {
  const min = dayBound(input.min, today);
  const max = dayBound(input.max, today);
  if (min === undefined || max === undefined) {
    return 'has a bound outside the years 0000 to 9999';
  }
  if (min !== null && day < min) return `must be on or after ${min}`;
  if (max !== null && day > max) return `must be on or before ${max}`;
  return null;
}

function coerce(input: InputDeclaration, raw: unknown, today: string): Checked {
  switch (input.type) {
    case 'string':
      return typeof raw === 'string' ? valid(raw) : invalid('must be text');
    case 'number':
      return toNumber(raw);
    case 'boolean':
      return toBoolean(raw);
    case 'date':
      return toDay(raw, today);
  }
}

function boundsProblem(
  input: InputDeclaration,
  value: InputValue,
  today: string,
): string | null {
  switch (input.type) {
    case 'string':
      return checkString(input, value as string);
    case 'number':
      return checkNumber(input, value as number);
    case 'date':
      return checkDay(input, value as string, today);
    case 'boolean':
      return null;
  }
}

/** The value of one input in its type and bounds; text is coerced. */
function checkValue(
  input: InputDeclaration,
  raw: unknown,
  today: string,
): Checked {
  const coerced = coerce(input, raw, today);
  if (!coerced.isValid) return coerced;
  const problem = boundsProblem(input, coerced.value, today);
  return problem === null ? coerced : invalid(problem);
}

function defaultOf(input: InputDeclaration, today: string): unknown {
  if (input.type !== 'date' || input.default === undefined)
    return input.default;
  return resolveDay(input.default, today) ?? '';
}

function unknownIssue(
  name: string,
  declarations: readonly InputDeclaration[],
): InputIssue {
  const names = declarations.map((input) => input.name);
  const declared =
    names.length === 0 ? 'declares no inputs' : `declares ${names.join(', ')}`;
  const subject = INPUT_NAME_PATTERN.test(name)
    ? `Input "${name}" is not declared`
    : 'An input name is not valid';
  return { name, message: `${subject}; this recording ${declared}.` };
}

function exceedsEnvironmentLimit(values: InputValues): boolean {
  const bytes = new TextEncoder().encode(JSON.stringify(values)).length;
  return bytes > MAX_INPUTS_JSON_BYTES;
}

const TOO_LARGE: InputResolution = {
  kind: 'invalid',
  issues: [
    {
      name: 'inputs',
      message: `The inputs hold more than ${String(MAX_INPUTS_JSON_BYTES)} bytes once resolved; shorten the values.`,
    },
  ],
};

/**
 * The values of a run: supplied ones checked and coerced, defaults for the
 * rest, relative days read against `today`. Every problem is reported, by
 * input name, and a supplied value is never quoted: it may be a secret.
 */
export function resolveInputs(
  declarations: readonly InputDeclaration[],
  supplied: Readonly<Record<string, unknown>>,
  today: string,
): InputResolution {
  const declared = new Set(declarations.map((input) => input.name));
  const issues = Object.keys(supplied)
    .filter((name) => !declared.has(name))
    .map((name) => unknownIssue(name, declarations));
  const values: [string, InputValue][] = [];
  for (const input of declarations) {
    const isSupplied = Object.hasOwn(supplied, input.name);
    if (!isSupplied && input.isRequired) {
      issues.push({
        name: input.name,
        message: `Input "${input.name}" is required.`,
      });
      continue;
    }
    const raw = isSupplied ? supplied[input.name] : defaultOf(input, today);
    const checked = checkValue(input, raw, today);
    if (checked.isValid) values.push([input.name, checked.value]);
    else
      issues.push({
        name: input.name,
        message: `Input "${input.name}" ${checked.problem}.`,
      });
  }
  if (issues.length > 0) return { kind: 'invalid', issues };
  const resolved = Object.fromEntries(values);
  if (exceedsEnvironmentLimit(resolved)) return TOO_LARGE;
  return { kind: 'resolved', values: resolved };
}
