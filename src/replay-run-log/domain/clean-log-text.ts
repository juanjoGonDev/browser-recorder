import { reduceUrl } from '../../shared/domain/reduce-url.ts';
import { sanitize } from '../../shared/domain/terminal-text.ts';
import { redactValues } from './redact-values.ts';

const URL_IN_TEXT = /[a-z][a-z0-9+.-]*:\/\/[^\s"'<>`]+/giu;
const UNREADABLE_URL = '[url]';

function reduceUrlsIn(text: string): string {
  return text.replaceAll(URL_IN_TEXT, (found) => {
    const reduced = reduceUrl(found);
    return reduced === '' ? UNREADABLE_URL : reduced;
  });
}

/**
 * Free text from a script or the engine can quote a URL with a token in it or
 * a value the recording typed: URLs are reduced, typed values blanked and
 * control characters replaced before the text reaches the log.
 */
export function cleanLogText(
  text: string,
  typedValues: readonly string[],
): string {
  // Blank first: a typed value holding `://` would be mangled by the reduction.
  // Blank again after it, because reduction can expose a value in a path.
  const blanked = redactValues(text, typedValues);
  return sanitize(redactValues(reduceUrlsIn(blanked), typedValues));
}
