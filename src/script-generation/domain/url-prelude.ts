// The URL reduction the runtime applies before anything is printed. It must
// give the same answers as shared/domain/reduce-url.ts: both run the table in
// tests/support/url-reduction-cases.ts. Plain JavaScript inside a string: no
// backticks and no dollar-brace.
export const urlPrelude = String.raw`const WEB_PROTOCOLS = ['http:', 'https:'];
const KEPT_PROTOCOL = 'about:';

// Where a URL points and nothing it carries; other schemes shrink to their
// protocol because the rest may be an inline payload.
function reduceUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  if (WEB_PROTOCOLS.includes(parsed.protocol)) return parsed.origin + parsed.pathname;
  if (parsed.protocol === KEPT_PROTOCOL) return parsed.protocol + parsed.pathname;
  return parsed.protocol;
}
`;
