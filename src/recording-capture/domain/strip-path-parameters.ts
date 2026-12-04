/**
 * Drops `;name=value` path parameters (`;jsessionid=...` and the like) from a
 * URL. They change on every session, so a replay waiting for them would fail
 * on any other day. Only the path is touched; anything else, including a URL
 * with no such parameter, comes back unchanged.
 */
export function stripPathParameters(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (!parsed.pathname.includes(';')) return url;
  parsed.pathname = parsed.pathname
    .split('/')
    .map((segment) => segment.split(';')[0])
    .join('/');
  return parsed.href;
}
