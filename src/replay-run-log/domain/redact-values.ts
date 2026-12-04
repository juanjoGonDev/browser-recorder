import type { RecordingEvent } from '../../shared/domain/recording-event.ts';

const REDACTED = '[redacted]';
// Shorter values would also blank ordinary words in a message.
const MIN_REDACTED_LENGTH = 4;

const LINE_BREAK = /\r?\n/u;

function typedBy(event: RecordingEvent): readonly string[] {
  if (event.kind === 'fill') return [event.value];
  if (event.kind === 'select-option') return event.values;
  if (event.kind === 'dialog' && event.promptText !== null) {
    return [event.promptText];
  }
  return [];
}

/** Total: a lone surrogate has no percent form, so it has no variant. */
function encodeComponent(line: string): string {
  try {
    return encodeURIComponent(line);
  } catch {
    return '';
  }
}

/** The way a browser writes the text into a URL path: a space is `%20`, `+` and `@` stay. */
function encodePath(line: string): string {
  const url = new URL('http://host/');
  url.pathname = line;
  return url.pathname.slice(1);
}

/**
 * Free text is matched one line at a time, so each line of a multi-line value
 * is a secret of its own, and a URL may carry the percent-encoded form.
 */
function variantsOf(value: string): readonly string[] {
  const lines = value.split(LINE_BREAK);
  const encoded = lines.flatMap((line) => [
    encodeComponent(line),
    encodePath(line),
  ]);
  return [...new Set([value, ...lines, ...encoded])].filter(
    (variant) => variant !== '',
  );
}

/** The values a recording types: what must never appear in a log. */
export function collectTypedValues(
  events: readonly RecordingEvent[],
): readonly string[] {
  return events
    .flatMap(typedBy)
    .flatMap(variantsOf)
    .filter((value) => value !== '');
}

/**
 * Defense in depth for free text (messages, warnings, output tails): a typed
 * value that found its way into one is blanked. The longest values go first so
 * a value that contains another is replaced whole.
 */
export function redactValues(text: string, values: readonly string[]): string {
  const secrets = values
    .filter((value) => value.length >= MIN_REDACTED_LENGTH)
    .sort((first, second) => second.length - first.length);
  return secrets.reduce(
    (current, secret) => current.split(secret).join(REDACTED),
    text,
  );
}

const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/gu;

/**
 * Same blanking, whatever the case. A URL parser lowercases the scheme and the
 * host, so a typed `HTTPS` or `Site.Test` reaches the log in lowercase.
 */
export function redactValuesIgnoringCase(
  text: string,
  values: readonly string[],
): string {
  const secrets = values
    .filter((value) => value.length >= MIN_REDACTED_LENGTH)
    .sort((first, second) => second.length - first.length)
    .map((value) => value.replaceAll(REGEX_SPECIALS, String.raw`\$&`));
  if (secrets.length === 0) return text;
  return text.replace(new RegExp(secrets.join('|'), 'giu'), REDACTED);
}
