import { reduceUrl } from '../../shared/domain/reduce-url.ts';

/** Shorter values would also blank ordinary words in a message. */
export const MIN_REDACTED_LENGTH = 4;

/** One URL whose path is set again and again: building one per line is slow. */
const PATH_WRITER = new URL('http://host/');
const LINE_BREAK = /\r?\n/u;
const WEB_URL = /^https?:/iu;
/** The slash a parser adds to a URL with no path is not part of what was typed. */
const ORIGIN_ONLY_SLASH = /^([a-z]+:\/\/[^/]*)\/$/iu;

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
  PATH_WRITER.pathname = line;
  return PATH_WRITER.pathname.slice(1);
}

/**
 * A typed URL reaches the log reduced (the decoder drops its query, fragment
 * and credentials), so the reduced form is a secret as well.
 */
function reducedForm(text: string): string {
  if (!WEB_URL.test(text)) return '';
  return reduceUrl(text).replace(ORIGIN_ONLY_SLASH, '$1');
}

/**
 * Free text is matched one line at a time, so each line of a multi-line value
 * is a secret of its own. The whole value only adds a secret when a line is
 * too short to be one: otherwise its lines already cover it.
 */
function textsOf(value: string): readonly string[] {
  const lines = value.split(LINE_BREAK);
  const isCovered = lines.every((line) => line.length >= MIN_REDACTED_LENGTH);
  return lines.length > 1 && isCovered ? lines : [value, ...lines];
}

/**
 * What a recording typed can reach a log as: the text, each of its lines, the
 * percent-encoded and browser path-encoded forms of a line, and the reduced
 * form of a web URL. Values shorter than the minimum are dropped.
 */
export function variantsOf(value: string): readonly string[] {
  const variants = new Set<string>();
  for (const text of textsOf(value)) {
    variants.add(text);
    variants.add(encodeComponent(text));
    variants.add(encodePath(text));
    variants.add(reducedForm(text));
  }
  return [...variants].filter(
    (variant) => variant.length >= MIN_REDACTED_LENGTH,
  );
}
