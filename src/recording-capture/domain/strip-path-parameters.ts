/**
 * Keeps, in each path segment, only the text before its first `;`: the
 * parameters of `;jsessionid=...` and the like change on every session, so a
 * replay waiting for them would fail on any other day. The rule drops
 * everything after the `;`, not only `;name=value` forms, so two addresses
 * that differ only in path parameters count as the same one. Only the path is
 * touched; anything else, including a URL with no `;` in its path, comes back
 * unchanged.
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
