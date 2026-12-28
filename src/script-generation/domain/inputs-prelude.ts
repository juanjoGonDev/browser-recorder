import { INPUT_NAME_PATTERN as SHARED_INPUT_NAME } from '../../shared/domain/recording-inputs.ts';

const INPUT_NAME_SOURCE = SHARED_INPUT_NAME.source;
// Typed inputs at replay time, emitted only for a recording that uses them.
// The resolution rules are the app's (shared/domain/resolve-inputs.ts) in
// plain JavaScript, for a script run by hand: both run the table in
// tests/support/input-cases.ts. Needs the condition prelude's day helpers.
// Plain JavaScript inside a raw string: no backticks and no dollar-brace.
export const inputsPrelude = String.raw`const INPUTS_ENV = 'BROWSER_RECORDER_INPUTS';
const MAX_INPUTS_JSON_BYTES = 16384;
const INPUTS_EXIT_CODE = 2;
const INPUT_NAME_PATTERN = /${INPUT_NAME_SOURCE}/u;
const MAX_STRING_INPUT_LENGTH = 2000;
const MAX_INPUT_DAYS = 3660;
const NUMBER_TEXT = /^-?\d+(\.\d+)?$/u;
const DAY_TEXT = /^\d{4}-\d{2}-\d{2}$/u;
const DISTANCE_TEXT = /^[+-]\d{1,4}$/u;
const DAY_RULE = 'must be a day written yyyy-MM-dd, today, +N or -N';
const INPUT_MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
};
const TEXT_INPUT_TYPES = ['', 'text', 'search', 'tel', 'url', 'email', 'password'];
const MAX_SHOWN_TYPE_LENGTH = 20;

class InputError extends Error {}

// null outside years 0000-9999, where toISOString writes a signed year.
function inputDayText(day) {
  const text = new Date(day * DAY_MS).toISOString().slice(0, 10);
  return DAY_TEXT.test(text) ? text : null;
}

function inputDayNumber(text) {
  const [year, month, day] = text.split('-');
  return dayOf(year, month, day);
}

function readInputDay(text, today) {
  if (DAY_TEXT.test(text) && inputDayNumber(text) !== null) return text;
  if (text === 'today') return today;
  if (!DISTANCE_TEXT.test(text) || Math.abs(Number(text)) > MAX_INPUT_DAYS) return null;
  return inputDayText(inputDayNumber(today) + Number(text));
}

function resolveInputDay(value, today) {
  return value.kind === 'absolute' ? value.date : inputDayText(inputDayNumber(today) + value.days);
}

const inputValue = (value) => ({ isValid: true, value });
const inputProblem = (problem) => ({ isValid: false, problem });

const INPUT_COERCERS = {
  string: (raw) => (typeof raw === 'string' ? inputValue(raw) : inputProblem('must be text')),
  boolean(raw) {
    if (typeof raw === 'boolean') return inputValue(raw);
    return raw === 'true' || raw === 'false' ? inputValue(raw === 'true') : inputProblem('must be true or false');
  },
  number(raw) {
    if (typeof raw === 'number' && Number.isFinite(raw)) return inputValue(raw);
    // 400 digits pass the pattern and convert to Infinity.
    const number = typeof raw === 'string' && NUMBER_TEXT.test(raw) ? Number(raw) : Number.NaN;
    return Number.isFinite(number) ? inputValue(number) : inputProblem('must be a number');
  },
  date(raw, today) {
    const day = typeof raw === 'string' ? readInputDay(raw, today) : null;
    return day === null ? inputProblem(DAY_RULE) : inputValue(day);
  },
};

function stringInputProblem(input, value) {
  const maxLength = input.maxLength ?? MAX_STRING_INPUT_LENGTH;
  if (value.length > maxLength) return 'must be at most ' + maxLength + ' characters';
  if (value.length < (input.minLength ?? 0)) return 'must be at least ' + input.minLength + ' characters';
  const options = input.options ?? [value];
  return options.includes(value) ? null : 'must be one of ' + options.map((option) => '"' + option + '"').join(', ');
}

function numberInputProblem(input, value) {
  if (input.isInteger === true && !Number.isInteger(value)) return 'must be a whole number';
  if (input.min !== undefined && value < input.min) return 'must be at least ' + input.min;
  if (input.max !== undefined && value > input.max) return 'must be at most ' + input.max;
  return null;
}

// null: no bound; undefined: a bound outside years 0000-9999.
function dayBound(bound, today) {
  return bound === undefined ? null : (resolveInputDay(bound, today) ?? undefined);
}

function dayInputProblem(input, value, today) {
  const min = dayBound(input.min, today);
  const max = dayBound(input.max, today);
  if (min === undefined || max === undefined) return 'has a bound outside the years 0000 to 9999';
  if (min !== null && value < min) return 'must be on or after ' + min;
  if (max !== null && value > max) return 'must be on or before ' + max;
  return null;
}

const INPUT_BOUNDS = {
  string: stringInputProblem,
  number: numberInputProblem,
  date: dayInputProblem,
  boolean: () => null,
};

function checkInput(input, raw, today) {
  const coerced = INPUT_COERCERS[input.type](raw, today);
  if (!coerced.isValid) return coerced;
  const problem = INPUT_BOUNDS[input.type](input, coerced.value, today);
  return problem === null ? coerced : inputProblem(problem);
}

function unknownInputIssue(name, declarations) {
  const names = declarations.map((input) => input.name);
  const declared = names.length === 0 ? 'declares no inputs' : 'declares ' + names.join(', ');
  const subject = INPUT_NAME_PATTERN.test(name) ? 'Input "' + name + '" is not declared' : 'An input name is not valid';
  return { name, message: subject + '; this recording ' + declared + '.' };
}

function inputDefault(input, today) {
  if (input.type !== 'date' || input.default === undefined) return input.default;
  return resolveInputDay(input.default, today) ?? '';
}

// Every problem, by input name; a supplied value is never quoted.
function resolveInputValues(declarations, supplied, today) {
  const declared = new Set(declarations.map((input) => input.name));
  const issues = Object.keys(supplied).filter((name) => !declared.has(name)).map((name) => unknownInputIssue(name, declarations));
  const values = [];
  for (const input of declarations) {
    const isSupplied = Object.hasOwn(supplied, input.name);
    if (!isSupplied && input.isRequired) {
      issues.push({ name: input.name, message: 'Input "' + input.name + '" is required.' });
      continue;
    }
    const checked = checkInput(input, isSupplied ? supplied[input.name] : inputDefault(input, today), today);
    if (checked.isValid) values.push([input.name, checked.value]);
    else issues.push({ name: input.name, message: 'Input "' + input.name + '" ' + checked.problem + '.' });
  }
  return issues.length > 0 ? { kind: 'invalid', issues } : { kind: 'resolved', values: Object.fromEntries(values) };
}

function readSuppliedInputs(env) {
  const text = env[INPUTS_ENV];
  if (text === undefined || text === '') return {};
  if (Buffer.byteLength(text, 'utf8') > MAX_INPUTS_JSON_BYTES) {
    throw new InputError(INPUTS_ENV + ' must hold at most ' + MAX_INPUTS_JSON_BYTES + ' bytes');
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    value = null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InputError(INPUTS_ENV + ' must hold a JSON object');
  }
  return value;
}

// Exits once the line is flushed; the promise never settles, so the script
// stops before it opens a browser.
function failInputs(message) {
  process.stdout.write('::error - ' + JSON.stringify(message) + '\n', () => process.exit(INPUTS_EXIT_CODE));
  return new Promise(() => {});
}

function readInputs(declarations, env = process.env) {
  let result;
  try {
    const today = inputDayText(todayOf(env, new Date()));
    result = resolveInputValues(declarations, readSuppliedInputs(env), today);
  } catch (error) {
    return failInputs(error.message);
  }
  if (result.kind === 'invalid') return failInputs(result.issues.map((issue) => issue.message).join(' '));
  return { types: new Map(declarations.map((input) => [input.name, input.type])), values: result.values };
}

function formatInputDay(day, format = 'yyyy-MM-dd', language = 'en') {
  const [year, month, date] = day.split('-');
  if (format === 'dd/MM/yyyy') return date + '/' + month + '/' + year;
  if (format === 'MM/dd/yyyy') return month + '/' + date + '/' + year;
  if (format !== 'd MMMM yyyy') return day;
  const name = INPUT_MONTHS[language][Number(month) - 1];
  const joiner = language === 'es' ? ' de ' : ' ';
  return Number(date) + joiner + name + joiner + year;
}

// A number as plain decimals: never 1e+21 or 1e-7.
function plainNumber(value) {
  const text = String(value);
  const match = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/iu.exec(text);
  if (match === null) return text;
  const [, sign, whole, fraction = '', exponent] = match;
  const digits = whole + fraction;
  const point = whole.length + Number(exponent);
  if (point <= 0) return sign + '0.' + '0'.repeat(-point) + digits;
  if (point >= digits.length) return sign + digits + '0'.repeat(point - digits.length);
  return sign + digits.slice(0, point) + '.' + digits.slice(point);
}

// The ISO week a day falls in: the week of its Thursday.
function isoWeekOf(day) {
  const time = inputDayNumber(day) * DAY_MS;
  const thursday = new Date(time + (3 - ((new Date(time).getUTCDay() + 6) % 7)) * DAY_MS);
  const year = thursday.getUTCFullYear();
  const january1 = new Date(0);
  january1.setUTCFullYear(year, 0, 1);
  const week = 1 + Math.floor((thursday.getTime() - january1.getTime()) / DAY_MS / 7);
  return String(year).padStart(4, '0') + '-W' + String(week).padStart(2, '0');
}

const NATIVE_DAY_VALUES = {
  date: (day) => day,
  month: (day) => day.slice(0, 7),
  week: isoWeekOf,
  'datetime-local': (day) => day + 'T00:00',
};

// The value a field takes for a day, or null for a text field that types it.
async function nativeDayValue(locator, day) {
  const type = ((await locator.getAttribute('type', { timeout: DEFAULT_WAIT_MS })) ?? '').trim().toLowerCase();
  if (Object.hasOwn(NATIVE_DAY_VALUES, type)) return NATIVE_DAY_VALUES[type](day);
  if (TEXT_INPUT_TYPES.includes(type)) return null;
  throw new Error('A date cannot be filled into an input of type "' + type.slice(0, MAX_SHOWN_TYPE_LENGTH) + '"');
}

function createInputValues(inputs) {
  const valueOf = (name) => {
    if (!Object.hasOwn(inputs.values, name)) throw new Error('Input "' + name + '" has no value');
    return inputs.values[name];
  };
  const show = (part) => {
    const value = valueOf(part.name);
    if (inputs.types.get(part.name) === 'date') return formatInputDay(value, part.format, part.language);
    return typeof value === 'number' ? plainNumber(value) : String(value);
  };
  const render = (parts, encode) => parts.map((part) => (typeof part === 'string' ? part : encode(show(part)))).join('');
  return { valueOf, render };
}

// Adds the input calls to the runtime. A URL keeps the origin its template
// writes out, whatever the values hold. A day goes into a native date field
// at once, because typing one depends on the browser's locale; a text field
// types it like any fill.
function withInputs(rt, inputs) {
  const { valueOf, render } = createInputValues(inputs);
  return Object.assign(rt, {
    input: valueOf,
    text: (parts) => render(parts, (text) => text),
    url(origin, parts) {
      const url = render(parts, encodeURIComponent);
      if (new URL(url).origin !== origin) throw new Error('The address left ' + origin + ' once its inputs were filled in');
      return url;
    },
    fillDay: (locator, part, options = {}) =>
      rt.fill(locator, rt.text([part]), { ...options, nativeValue: () => nativeDayValue(locator, valueOf(part.name)) }),
  });
}
`;
