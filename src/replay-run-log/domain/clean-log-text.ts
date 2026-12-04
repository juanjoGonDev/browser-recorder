import { reduceUrl } from '../../shared/domain/reduce-url.ts';
import { sanitize } from '../../shared/domain/terminal-text.ts';
import { redactValues } from './redact-values.ts';

const URL_IN_TEXT = /[a-z][a-z0-9+.-]*:\/\/[^\s"'<>`]+/giu;
const UNREADABLE_URL = '[url]';
const SCHEME_SEPARATOR = '://';
const QUERY_OR_FRAGMENT = /[?#].*$/su;
const AUTHORITY_END = /[/\\]/u;

/**
 * Reduces a span that blanking made unparseable (`[redacted]` in a scheme or a
 * host). Query, fragment and credentials still go; what is left is text.
 */
function reduceLoosely(blanked: string): string {
  const withoutQuery = blanked.replace(QUERY_OR_FRAGMENT, '');
  const separator = withoutQuery.indexOf(SCHEME_SEPARATOR);
  if (separator === -1) return withoutQuery;
  const authorityStart = separator + SCHEME_SEPARATOR.length;
  const rest = withoutQuery.slice(authorityStart);
  const pathStart = rest.search(AUTHORITY_END);
  const authority = pathStart === -1 ? rest : rest.slice(0, pathStart);
  const path = pathStart === -1 ? '' : rest.slice(pathStart);
  const host = authority.slice(authority.lastIndexOf('@') + 1);
  return withoutQuery.slice(0, authorityStart) + host + path;
}

/**
 * A span no typed value touches is reduced as a URL. A span a typed value
 * touches is blanked first (a value holding `://` would be mangled by the
 * reduction) and then reduced, loosely when the blanking broke the URL.
 */
function reduceSpan(span: string, typedValues: readonly string[]): string {
  const blanked = redactValues(span, typedValues);
  if (blanked === span) {
    const reduced = reduceUrl(span);
    return reduced === '' ? UNREADABLE_URL : reduced;
  }
  const reduced = reduceUrl(blanked);
  return reduced === '' ? reduceLoosely(blanked) : reduced;
}

/**
 * Free text from a script or the engine can quote a URL with a token in it or
 * a value the recording typed: URLs are reduced and typed values blanked,
 * whichever overlaps the other, and control characters are replaced, before
 * the text reaches the log.
 */
export function cleanLogText(
  text: string,
  typedValues: readonly string[],
): string {
  const reduced = text.replaceAll(URL_IN_TEXT, (span) =>
    reduceSpan(span, typedValues),
  );
  return sanitize(redactValues(reduced, typedValues));
}
