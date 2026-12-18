import { MAX_STRING_INPUT_LENGTH } from '../../shared/domain/recording-inputs.ts';

/** One thing wrong in a client-written step, at its field path. */
export interface StrictProblem {
  readonly path: string;
  readonly message: string;
}

export type Fields = Readonly<Record<string, unknown>>;

export const MAX_STEP_TEXT = MAX_STRING_INPUT_LENGTH;

const LOCATOR_KEYS: Readonly<Record<string, readonly string[]>> = {
  'test-id': ['testId'],
  role: ['role', 'name'],
  label: ['text'],
  placeholder: ['text'],
  text: ['text'],
  css: ['selector'],
};
const TARGET_KEYS = ['locator', 'nth', 'framePath', 'description'];

export function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function problem(path: string, message: string): StrictProblem {
  return { path, message };
}

export function isText(value: unknown, minLength = 0): value is string {
  return (
    typeof value === 'string' &&
    value.length >= minLength &&
    value.length <= MAX_STEP_TEXT
  );
}

/** The first field of `fields` that `known` does not list, as a problem. */
export function unknownKey(
  fields: Fields,
  known: readonly string[],
  where: { readonly path: string; readonly what: string },
): StrictProblem | null {
  const extra = Object.keys(fields).find((key) => !known.includes(key));
  return extra === undefined
    ? null
    : problem(
        `${where.path}.${extra}`,
        `is not a known field of ${where.what}`,
      );
}

/** The first key of `required` that `fields` lacks, as a problem. */
export function missingKey(
  fields: Fields,
  required: readonly string[],
  path: string,
): StrictProblem | null {
  const absent = required.find((key) => !(key in fields));
  return absent === undefined
    ? null
    : problem(`${path}.${absent}`, 'is required');
}

function locatorProblem(value: unknown, path: string): StrictProblem | null {
  if (!isFields(value)) return problem(path, 'must be an object');
  const kind = value['kind'];
  const keys = typeof kind === 'string' ? LOCATOR_KEYS[kind] : undefined;
  if (keys === undefined) {
    const kinds = Object.keys(LOCATOR_KEYS).join(', ');
    return problem(`${path}.kind`, `must be one of ${kinds}`);
  }
  const known = ['kind', ...keys];
  const issue =
    unknownKey(value, known, { path, what: `a ${String(kind)} locator` }) ??
    missingKey(value, known, path);
  if (issue !== null) return issue;
  const empty = keys.find((key) => !isText(value[key], 1));
  return empty === undefined
    ? null
    : problem(`${path}.${empty}`, 'must be non-empty text');
}

function isNth(value: unknown): boolean {
  return value === null || (Number.isInteger(value) && Number(value) >= 0);
}

function isFramePath(value: unknown): boolean {
  return Array.isArray(value) && value.every((frame) => isText(frame, 1));
}

/** The problem of a step target (locator, nth, framePath, description). */
export function targetProblem(
  value: unknown,
  path: string,
): StrictProblem | null {
  if (!isFields(value)) return problem(path, 'must be an object');
  const issue =
    unknownKey(value, TARGET_KEYS, { path, what: 'a target' }) ??
    missingKey(value, TARGET_KEYS, path);
  if (issue !== null) return issue;
  if (!isNth(value['nth'])) {
    return problem(`${path}.nth`, 'must be null or a whole number from 0');
  }
  if (!isFramePath(value['framePath'])) {
    return problem(`${path}.framePath`, 'must be a list of selectors');
  }
  if (!isText(value['description'])) {
    return problem(`${path}.description`, 'must be text');
  }
  return locatorProblem(value['locator'], `${path}.locator`);
}
