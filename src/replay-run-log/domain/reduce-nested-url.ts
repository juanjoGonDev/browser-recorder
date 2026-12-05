import { reduceUrl } from '../../shared/domain/reduce-url.ts';
import { findSchemeStart } from './url-spans.ts';

export const UNREADABLE_URL = '[url]';
/** A URL nested deeper than this is not read any further. */
const MAX_NESTED_URLS = 8;

/**
 * Where the first URL nested in `url` starts, or -1: the search starts right
 * after the scheme's colon, so it finds a nested URL whatever the scheme,
 * with or without `//`.
 */
export function nestedUrlStart(url: string): number {
  return findSchemeStart(url, url.indexOf(':') + 1);
}

/**
 * A URL nested in the path of a URL keeps its own userinfo through the outer
 * reduction, so every later scheme in the path is reduced as well, down to a
 * fixed depth: what lies deeper is not read.
 */
function reduceNested(reduced: string): string {
  let head = '';
  let current = reduced;
  for (let depth = 0; ; depth += 1) {
    const nested = nestedUrlStart(current);
    if (nested === -1) return head + current;
    head += current.slice(0, nested);
    const inner =
      depth < MAX_NESTED_URLS ? reduceUrl(current.slice(nested)) : '';
    if (inner === '') return head + UNREADABLE_URL;
    current = inner;
  }
}

/**
 * A URL reduced from its ORIGINAL text, nested URLs included, whatever the
 * scheme of each; empty when the text is not a URL.
 */
export function reduceUrlText(text: string): string {
  return reduceNested(reduceUrl(text));
}
