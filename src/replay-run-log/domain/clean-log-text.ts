import { reduceUrl } from '../../shared/domain/reduce-url.ts';
import { sanitize } from '../../shared/domain/terminal-text.ts';
import { REDACTED, type ValueRedactor } from './redact-values.ts';

/**
 * A serialized URL can hold `'` and a backtick raw (path, userinfo, query,
 * fragment), so the span runs up to what it cannot hold; the punctuation that
 * only wraps it in prose is trimmed afterwards.
 */
const URL_IN_TEXT = /[a-z][a-z0-9+.-]*:\/\/[^\s"<>]+/giu;
const SCHEME_START = /[a-z][a-z0-9+.-]*:\/\//giu;
const TRAILING_WRAPPER = /['`,.;:!?\]}]+$/u;
const UNREADABLE_URL = '[url]';
const WEB_SCHEME = /^https?:/iu;

function countOf(text: string, character: string): number {
  return text.split(character).length - 1;
}

/**
 * A `)` only wraps the URL when it ends the span and nothing opened it; any
 * other character is part of the URL, so the reduction still sees its query,
 * fragment and credentials and drops them.
 */
function isUnbalancedClose(url: string): boolean {
  return url.endsWith(')') && countOf(url, ')') > countOf(url, '(');
}

/** The part of the span that belongs to the URL, and the wrapper after it. */
function splitWrapper(span: string): readonly [url: string, wrapper: string] {
  let url = span;
  for (;;) {
    const trimmed = url.replace(TRAILING_WRAPPER, '');
    const next = isUnbalancedClose(trimmed) ? trimmed.slice(0, -1) : trimmed;
    if (next === url) break;
    url = next;
  }
  return [url, span.slice(url.length)];
}

/**
 * A URL nested in the path of a web URL keeps its own userinfo through the
 * outer reduction, so every later scheme in the path is reduced as well.
 */
function reduceNested(reduced: string): string {
  const afterOuter = reduced.indexOf('://') + 3;
  SCHEME_START.lastIndex = afterOuter;
  const nested = SCHEME_START.exec(reduced);
  if (nested === null) return reduced;
  const head = reduced.slice(0, nested.index);
  const inner = reduceUrl(reduced.slice(nested.index));
  return head + (inner === '' ? UNREADABLE_URL : reduceNested(inner));
}

/**
 * The span is reduced from its ORIGINAL text, so credentials, query and
 * fragment go whatever a typed value covers; typed values are blanked in what
 * is left, in any case. A scheme other than web shrinks to its protocol, so a
 * span a typed value touches is blanked whole.
 */
function reduceSpan(span: string, redact: ValueRedactor): string {
  const reduced = reduceUrl(span);
  if (reduced === '') return UNREADABLE_URL;
  if (WEB_SCHEME.test(reduced)) return redact(reduceNested(reduced));
  return redact(span) === span ? reduced : REDACTED;
}

function reduceUrlsIn(text: string, redact: ValueRedactor): string {
  return text.replaceAll(URL_IN_TEXT, (span) => {
    const [url, wrapper] = splitWrapper(span);
    return reduceSpan(url, redact) + wrapper;
  });
}

/**
 * Free text from a script or the engine can quote a URL with a token in it or
 * a value the recording typed: URLs are reduced and typed values blanked,
 * whichever overlaps the other, and control characters are replaced, before
 * the text reaches the log.
 */
export function cleanLogText(text: string, redact: ValueRedactor): string {
  return sanitize(redact(reduceUrlsIn(text, redact)));
}
