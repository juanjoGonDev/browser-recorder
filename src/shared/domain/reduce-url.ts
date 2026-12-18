const WEB_PROTOCOLS: readonly string[] = ['http:', 'https:'];
const KEPT_PROTOCOL = 'about:';

/**
 * Where a URL points and nothing it carries: web URLs keep origin and path,
 * `about:` pages stay readable, every other scheme (data, blob, file) shrinks
 * to its protocol because its remainder may be an inline payload. Text that is
 * not a URL gives an empty string.
 */
export function reduceUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  if (WEB_PROTOCOLS.includes(parsed.protocol)) {
    return parsed.origin + parsed.pathname;
  }
  if (parsed.protocol === KEPT_PROTOCOL)
    return parsed.protocol + parsed.pathname;
  return parsed.protocol;
}
