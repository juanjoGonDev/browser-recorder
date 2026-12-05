import { reduceUrl } from '../../shared/domain/reduce-url.ts';
import { findSchemeStart } from './url-spans.ts';

export const UNREADABLE_URL = '[url]';
const WEB_SCHEME = /^https?:/iu;
const SCHEME_SEPARATOR = '://';
/** A URL nested deeper than this is not read any further. */
const MAX_NESTED_URLS = 8;

/**
 * A URL nested in the path of a web URL keeps its own userinfo through the
 * outer reduction, so every later scheme in the path is reduced as well, down
 * to a fixed depth: what lies deeper is not read.
 */
function reduceNested(reduced: string): string {
  let head = '';
  let current = reduced;
  for (let depth = 0; ; depth += 1) {
    const from = current.indexOf(SCHEME_SEPARATOR) + SCHEME_SEPARATOR.length;
    const nested = findSchemeStart(current, from);
    if (nested === -1) return head + current;
    head += current.slice(0, nested);
    const inner =
      depth < MAX_NESTED_URLS ? reduceUrl(current.slice(nested)) : '';
    if (inner === '') return head + UNREADABLE_URL;
    current = inner;
  }
}

/**
 * A URL reduced from its ORIGINAL text, nested URLs included; empty when the
 * text is not a URL.
 */
export function reduceUrlText(text: string): string {
  const reduced = reduceUrl(text);
  return WEB_SCHEME.test(reduced) ? reduceNested(reduced) : reduced;
}
