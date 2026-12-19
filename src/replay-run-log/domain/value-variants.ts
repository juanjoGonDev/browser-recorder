import { percentDecode } from './decode-url-piece.ts';

/** Shorter values would also blank ordinary words in a message. */
export const MIN_REDACTED_LENGTH = 4;
/** A supplied input is a declared secret, not a word a message happens to use. */
export const MIN_SUPPLIED_LENGTH = 3;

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
 * A text as typed, and without the whitespace around it when that differs: a
 * page or a URL parser may drop it. Both are kept, as either may be the one
 * long enough to be a secret once folded.
 */
function withTrimmed(text: string): string[] {
  const trimmed = text.trim();
  return trimmed === text ? [text] : [text, trimmed];
}

/**
 * Free text is matched one line at a time, so each line of a multi-line value
 * is a secret of its own. The whole value only adds a secret when a line is
 * too short to be one: otherwise its lines already cover it.
 */
function textsOf(value: string): readonly string[] {
  if (!value.includes('\n')) return withTrimmed(value);
  const lines = value.split(LINE_BREAK);
  const isCovered = lines.every(
    (line) => line.trim().length >= MIN_REDACTED_LENGTH,
  );
  const texts = lines.flatMap(withTrimmed);
  return isCovered ? texts : [...withTrimmed(value), ...texts];
}

/**
 * What a recording typed can reach free text as: the text and each of its
 * lines, each also percent-encoded and browser path-encoded. Values shorter
 * than the minimum are dropped.
 */
export function variantsOf(
  value: string,
  minLength: number = MIN_REDACTED_LENGTH,
): readonly string[] {
  const variants = new Set<string>();
  for (const text of textsOf(value)) {
    const component = encodeComponent(text);
    variants.add(text);
    variants.add(component);
    variants.add(encodePath(text, component));
  }
  return [...variants].filter((variant) => variant.length >= minLength);
}

/**
 * The texts whose runs no piece of a URL may share: the value as typed, whose
 * runs include those of any part of it, and the text its percent escapes
 * stand for.
 */
export function gramTextsOf(
  value: string,
  minLength: number = MIN_REDACTED_LENGTH,
): readonly string[] {
  if (value.length < minLength) return [];
  const decoded = percentDecode(value);
  return decoded === value ? [value] : [value, decoded];
}
