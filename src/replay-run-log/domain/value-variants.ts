import { formsOf } from './value-forms.ts';

/** Shorter values would also blank ordinary words in a message. */
export const MIN_REDACTED_LENGTH = 4;

/** One URL whose path is set again and again: building one per line is slow. */
const PATH_WRITER = new URL('http://host/');
const LINE_BREAK = /\r?\n/u;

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
 * What a recording typed can reach a log as: the text and each of its lines,
 * what a URL reduction leaves of them and every URL inside them reduced, each
 * also percent-encoded and browser path-encoded. Values shorter than the
 * minimum are dropped.
 */
export function variantsOf(value: string): readonly string[] {
  const variants = new Set<string>();
  for (const text of textsOf(value)) {
    for (const form of new Set(formsOf(text))) {
      variants.add(form);
      variants.add(encodeComponent(form));
      variants.add(encodePath(form));
    }
  }
  return [...variants].filter(
    (variant) => variant.length >= MIN_REDACTED_LENGTH,
  );
}
