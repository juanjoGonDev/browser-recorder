import { formsOf, hostFormOf, parsedUrlForms } from './value-forms.ts';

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
 * Free text is matched one line at a time, so each line of a multi-line value
 * is a secret of its own. The whole value only adds a secret when a line is
 * too short to be one: otherwise its lines already cover it. Whitespace around
 * a value or a line is not part of the secret: a page or a URL parser drops it.
 */
function textsOf(value: string): readonly string[] {
  const text = value.trim();
  if (!text.includes('\n')) return [text];
  const lines = text.split(LINE_BREAK).map((line) => line.trim());
  const isCovered = lines.every((line) => line.length >= MIN_REDACTED_LENGTH);
  return lines.length > 1 && isCovered ? lines : [text, ...lines];
}

/**
 * A browser drops the line breaks of a URL, so a multi-line value that holds
 * one also reaches a log as one URL.
 */
function wholeUrlForms(value: string): readonly string[] {
  return value.includes('\n') && value.includes('://')
    ? parsedUrlForms(value)
    : [];
}

/**
 * What a recording typed can reach a log as: the text and each of its lines,
 * what a URL reduction leaves of them and every URL inside them reduced, each
 * also percent-encoded and browser path-encoded, and the IDNA form of a short
 * one-line value. Values shorter than the minimum are dropped.
 */
export function variantsOf(value: string): readonly string[] {
  const variants = new Set<string>();
  const forms = textsOf(value).flatMap(formsOf);
  for (const form of new Set([...forms, ...wholeUrlForms(value)])) {
    const component = encodeComponent(form);
    variants.add(form);
    variants.add(component);
    variants.add(encodePath(form, component));
  }
  if (!value.includes('\n')) variants.add(hostFormOf(value));
  return [...variants].filter(
    (variant) => variant.length >= MIN_REDACTED_LENGTH,
  );
}
