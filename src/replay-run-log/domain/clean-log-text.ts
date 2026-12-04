import { reduceUrl } from '../../shared/domain/reduce-url.ts';
import { sanitize } from '../../shared/domain/terminal-text.ts';
import { redactValuesIgnoringCase } from './redact-values.ts';

const URL_IN_TEXT = /[a-z][a-z0-9+.-]*:\/\/[^\s"'<>`]+/giu;
const UNREADABLE_URL = '[url]';
const REDACTED = '[redacted]';
const WEB_SCHEME = /^https?:/iu;

/**
 * The span is reduced from its ORIGINAL text, so credentials, query and
 * fragment go whatever a typed value covers; typed values are blanked in what
 * is left, in any case. A scheme other than web shrinks to its protocol, so a
 * span a typed value touches is blanked whole.
 */
function reduceSpan(span: string, typedValues: readonly string[]): string {
  const reduced = reduceUrl(span);
  if (reduced === '') return UNREADABLE_URL;
  if (WEB_SCHEME.test(reduced)) {
    return redactValuesIgnoringCase(reduced, typedValues);
  }
  const isTouched = redactValuesIgnoringCase(span, typedValues) !== span;
  return isTouched ? REDACTED : reduced;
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
  return sanitize(redactValuesIgnoringCase(reduced, typedValues));
}
