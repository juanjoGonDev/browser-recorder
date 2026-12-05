/** Where a URL lies in a text: its characters, without the prose around it. */
export interface UrlSpan {
  readonly start: number;
  readonly end: number;
}

const SCHEME_SEPARATOR = '://';
/**
 * A serialized URL can hold `'`, a backtick and `"` raw (a host may hold a
 * `"`), so only these end the span: its query can never be left behind.
 */
const SPAN_RUN = /[^\s<>]*/uy;
const SCHEME_CHARACTER = /[a-z0-9+.-]/iu;
const LETTER = /[a-z]/iu;
const WRAPPER_CHARACTERS = new Set(Array.from(`'"\`,.;:!?]}`));

/** The index where the scheme before `separator` starts, or -1 when it has none. */
function schemeStart(text: string, from: number, separator: number): number {
  let first = -1;
  for (let index = separator - 1; index >= from; index -= 1) {
    const character = text.charAt(index);
    if (!SCHEME_CHARACTER.test(character)) break;
    if (LETTER.test(character)) first = index;
  }
  return first;
}

/**
 * The first `scheme://` at or after `from`, as the index of its scheme. Linear
 * in the text: the walk back from a separator stops at the first character no
 * scheme holds, and the separator's own `:` and `/` are such characters.
 */
export function findSchemeStart(text: string, from: number): number {
  let separator = text.indexOf(SCHEME_SEPARATOR, from);
  while (separator !== -1) {
    const start = schemeStart(text, from, separator);
    if (start !== -1) return start;
    separator = text.indexOf(SCHEME_SEPARATOR, separator + 1);
  }
  return -1;
}

function countOf(text: string, character: string): number {
  let count = 0;
  for (let index = text.indexOf(character); index !== -1;) {
    count += 1;
    index = text.indexOf(character, index + 1);
  }
  return count;
}

/**
 * Where the URL ends and the prose that wraps it starts: punctuation that
 * only wraps a URL, and a `)` that nothing opened. Any other character is part
 * of the URL, so its query, fragment and credentials are still dropped.
 */
function urlEnd(text: string, start: number, end: number): number {
  const span = text.slice(start, end);
  const opened = countOf(span, '(');
  let closed = countOf(span, ')');
  let length = span.length;
  for (;;) {
    const last = span.charAt(length - 1);
    if (WRAPPER_CHARACTERS.has(last)) {
      length -= 1;
    } else if (last === ')' && closed > opened) {
      length -= 1;
      closed -= 1;
    } else {
      break;
    }
  }
  return start + length;
}

/**
 * The URLs of a text, each taken whole up to the next whitespace, `<` or `>`,
 * wrapper punctuation at its end left out. Found on the ORIGINAL text, so the
 * indices are valid for the secret ranges too.
 */
export function findUrlSpans(text: string): UrlSpan[] {
  const spans: UrlSpan[] = [];
  let from = 0;
  for (;;) {
    const start = findSchemeStart(text, from);
    if (start === -1) return spans;
    const separator = text.indexOf(SCHEME_SEPARATOR, start);
    SPAN_RUN.lastIndex = separator + SCHEME_SEPARATOR.length;
    const run = SPAN_RUN.exec(text)?.[0] ?? '';
    const rawEnd = SPAN_RUN.lastIndex;
    from = rawEnd;
    if (run === '') continue;
    spans.push({ start, end: urlEnd(text, start, rawEnd) });
  }
}
