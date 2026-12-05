import { percentDecode } from './decode-url-piece.ts';

/** Shorter values would also blank ordinary words in a message. */
export const MIN_REDACTED_LENGTH = 4;

/** One URL whose path is set again and again: building one per line is slow. */
const PATH_WRITER = new URL('http://host/');
const LINE_BREAK = /\r?\n/u;
/** Without one of these, a path keeps the text as it is. */
const CHANGED_IN_PATH = /[\u0000-\u0020"#%/<>?\\`{}\u007f-\u{10ffff}]/u;
/** Without one of these, a path encodes the text as `encodeURIComponent` does. */
const PATH_NOT_COMPONENT = /[\t\n\r$%&+,/:;=@[\\\]^|\ud800-\udfff]/u;

/** Total: a lone surrogate has no percent form, so it has no variant. */
function encodeComponent(line: string): string {
  try {
    return encodeURIComponent(line);
  } catch {
    return '';
  }
}

/**
 * The way a browser writes the text into a URL path: a space is `%20`, `+`
 * and `@` stay. A text a path keeps, or encodes as `component` is, skips the
 * parser, which costs more than the rest of the variants of a short value.
 */
export function encodePath(text: string, component: string): string {
  if (!CHANGED_IN_PATH.test(text)) return text;
  if (!PATH_NOT_COMPONENT.test(text)) return component;
  PATH_WRITER.pathname = text;
  return PATH_WRITER.pathname.slice(1);
}

/**
 * Whitespace around a text is not part of the secret, as a page or a URL
 * parser drops it, unless the text is too short to be one without it.
 */
function secretOf(text: string): string {
  const trimmed = text.trim();
  return trimmed.length >= MIN_REDACTED_LENGTH ? trimmed : text;
}

/**
 * Free text is matched one line at a time, so each line of a multi-line value
 * is a secret of its own. The whole value only adds a secret when a line is
 * too short to be one: otherwise its lines already cover it.
 */
function textsOf(value: string): readonly string[] {
  if (!value.includes('\n')) return [secretOf(value)];
  const lines = value.split(LINE_BREAK);
  const isCovered = lines.every(
    (line) => line.trim().length >= MIN_REDACTED_LENGTH,
  );
  const secrets = lines.map(secretOf);
  return isCovered ? secrets : [secretOf(value), ...secrets];
}

/**
 * What a recording typed can reach free text as: the text and each of its
 * lines, each also percent-encoded and browser path-encoded. Values shorter
 * than the minimum are dropped.
 */
export function variantsOf(value: string): readonly string[] {
  const variants = new Set<string>();
  for (const text of textsOf(value)) {
    const component = encodeComponent(text);
    variants.add(text);
    variants.add(component);
    variants.add(encodePath(text, component));
  }
  return [...variants].filter(
    (variant) => variant.length >= MIN_REDACTED_LENGTH,
  );
}

/**
 * The texts whose runs no piece of a URL may share: the value as typed, whose
 * runs include those of any part of it, and the text its percent escapes
 * stand for.
 */
export function gramTextsOf(value: string): readonly string[] {
  if (value.length < MIN_REDACTED_LENGTH) return [];
  const decoded = percentDecode(value);
  return decoded === value ? [value] : [value, decoded];
}
