const FETCHABLE_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:']);

function parse(url: string, base?: string): URL | null {
  try {
    return new URL(url, base);
  } catch {
    return null;
  }
}

function isFetchable(url: URL): boolean {
  return (
    FETCHABLE_PROTOCOLS.has(url.protocol) &&
    url.username === '' &&
    url.password === ''
  );
}

/** Only plain http(s) URLs without credentials are ever requested. */
export function isFetchableIssuerUrl(url: string): boolean {
  const parsed = parse(url);
  return parsed !== null && isFetchable(parsed);
}

/** The next URL of a redirect, or null when it must not be followed. */
export function redirectTarget(
  from: string,
  location: string | undefined,
): string | null {
  if (location === undefined) return null;
  const target = parse(location, from);
  return target !== null && isFetchable(target) ? target.href : null;
}
