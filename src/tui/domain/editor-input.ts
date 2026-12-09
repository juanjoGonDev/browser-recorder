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
const URL_HELP = 'Type an http or https URL.';
const PASSWORD_HELP =
  'Type the new password, or press esc to keep the current one.';

function valid<T>(value: T): Checked<T> {
  return { isValid: true, value };
}

function invalid<T>(message: string): Checked<T> {
  return { isValid: false, message };
}

/** Seconds as typed, `1.5` or `1,5`, to whole milliseconds. */
export function parsePause(text: string): Checked<number> {
  const match = PAUSE_PATTERN.exec(text.trim());
  if (match === null) return invalid(PAUSE_HELP);
  const [, seconds = '0', fraction = ''] = match;
  const ms =
    Number(seconds) * MS_PER_SECOND +
    Number(fraction.padEnd(MILLISECOND_DIGITS, '0'));
  return ms <= MAX_PAUSE_MS ? valid(ms) : invalid(PAUSE_HELP);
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
