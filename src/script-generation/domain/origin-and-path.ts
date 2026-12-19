const SEGMENT_SEPARATOR = '/';
const PARAMETER_SEPARATOR = ';';

/**
 * Removes the `;name=value` parameters of every path segment, as a servlet
 * container adds `;jsessionid=...`: the same page is reached with and without
 * them. Query and fragment are not part of the pathname and stay untouched.
 */
export function stripPathParameters(pathname: string): string {
  return pathname
    .split(SEGMENT_SEPARATOR)
    .map((segment) => segment.split(PARAMETER_SEPARATOR)[0])
    .join(SEGMENT_SEPARATOR);
}

/**
 * What a wait for a URL compares: origin and pathname without path
 * parameters. A URL that does not parse is compared as it is.
 */
export function originAndPath(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.origin + stripPathParameters(parsed.pathname);
  } catch {
    return url;
  }
}
