import {
  MAX_ITERATIONS,
  MAX_WINDOW_MS,
  type Condition,
  type Predicate,
} from '../../shared/domain/condition.ts';
import { FormError, buildClause } from './clause-builders.ts';
import type { ConditionForm } from './condition-form.ts';

/** What an editor field accepts: the value to apply, or why it is refused. */
export type Checked<T> =
  | { readonly isValid: true; readonly value: T }
  | { readonly isValid: false; readonly message: string };

const MS_PER_SECOND = 1000;
const MAX_PAUSE_MS = 3600 * MS_PER_SECOND;
const MILLISECOND_DIGITS = 3;
// A comma is accepted too: many locales write decimals with one.
const PAUSE_PATTERN = /^(\d{1,4})(?:[.,](\d{1,3}))?$/u;
const ALLOWED_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:']);

const PAUSE_HELP = 'Type the pause in seconds, for example 1.5 (0 to 3600).';
const WINDOW_HELP = 'Type the window in seconds, for example 5 (0 to 60).';
const URL_HELP = 'Type an http or https URL.';
const PASSWORD_HELP =
  'Type the new password, or press esc to keep the current one.';

function valid<T>(value: T): Checked<T> {
  return { isValid: true, value };
}

function invalid<T>(message: string): Checked<T> {
  return { isValid: false, message };
}

function parseSeconds(text: string, maxMs: number, help: string) {
  const match = PAUSE_PATTERN.exec(text.trim());
  if (match === null) return invalid<number>(help);
  const [, seconds = '0', fraction = ''] = match;
  const ms =
    Number(seconds) * MS_PER_SECOND +
    Number(fraction.padEnd(MILLISECOND_DIGITS, '0'));
  return ms <= maxMs ? valid(ms) : invalid<number>(help);
}

/** The observation window of a condition, in seconds as typed. */
export function parseWindow(text: string): Checked<number> {
  return parseSeconds(text, MAX_WINDOW_MS, WINDOW_HELP);
}

/** The most a repeat can go round, as typed: a whole number from 1. */
export function parseIterations(text: string): Checked<number> {
  const count = Number(text.trim());
  const isCount =
    text.trim() !== '' &&
    Number.isInteger(count) &&
    count >= 1 &&
    count <= MAX_ITERATIONS;
  return isCount
    ? valid(count)
    : invalid(
        `Iterations: type a whole number from 1 to ${String(MAX_ITERATIONS)}.`,
      );
}

/** Seconds as typed, `1.5` or `1,5`, to whole milliseconds. */
export function parsePause(text: string): Checked<number> {
  return parseSeconds(text, MAX_PAUSE_MS, PAUSE_HELP);
}

/** Milliseconds as the shortest seconds text `parsePause` reads back. */
export function formatSeconds(ms: number): string {
  return String(Number((ms / MS_PER_SECOND).toFixed(MILLISECOND_DIGITS)));
}

/** The URL a `goto` loads or a `wait-for-url` waits for. */
export function checkStepUrl(text: string): Checked<string> {
  const trimmed = text.trim();
  if (!URL.canParse(trimmed)) return invalid(URL_HELP);
  return ALLOWED_PROTOCOLS.has(new URL(trimmed).protocol)
    ? valid(trimmed)
    : invalid(URL_HELP);
}

/**
 * Typed text is kept as it is. A password is never shown, so an empty one is
 * refused: an Enter by mistake would erase it unseen.
 */
export function checkFillText(
  text: string,
  isSensitive: boolean,
): Checked<string> {
  return isSensitive && text === '' ? invalid(PASSWORD_HELP) : valid(text);
}

/** The condition the form describes, or the first reason it cannot be one. */
export function buildCondition(form: ConditionForm): Checked<Condition> {
  const windowMs = parseWindow(form.window);
  if (!windowMs.isValid) return windowMs;
  try {
    const predicates = form.clauses.map((clause, at) =>
      buildClause(form, clause, at),
    );
    const [only] = predicates;
    const predicate: Predicate =
      predicates.length === 1 && only !== undefined
        ? only
        : { kind: form.join, predicates };
    return valid({ predicate, windowMs: windowMs.value });
  } catch (error) {
    if (error instanceof FormError) return invalid(error.message);
    throw error;
  }
}
