import type { UrlSpan } from './url-spans.ts';

/**
 * The parts of a web URL in the ORIGINAL text, found by reading the text and
 * not through a URL parser, so they say which characters the reduction drops
 * (credentials, query, fragment), which it keeps and where a host label is.
 */
export interface WebRegions {
  /** The credentials, `@` included; empty when the URL has none. */
  readonly userinfo: Region;
  /**
   * A host of lower-case letters, digits, dots and hyphens that a URL parser
   * keeps exactly as it is; `null` for any other.
   */
  readonly host: Region | null;
  readonly path: Region;
  /** Query and fragment. */
  readonly tail: Region;
}

export interface Region {
  readonly start: number;
  readonly end: number;
}

const SCHEME_SEPARATOR = '://';
const WEB_SCHEMES = new Set(['http', 'https']);
const AUTHORITY_END = new Set(['/', '\\', '?', '#']);
const PATH_END = new Set(['?', '#']);
const PLAIN_HOST = /^([a-z0-9.-]+)(?::[0-9]*)?$/u;
const LETTER = /[a-z]/u;

/** The index of the first of `stops` in `text`, or its length. */
function firstOf(text: string, stops: ReadonlySet<string>): number {
  for (let index = 0; index < text.length; index += 1) {
    if (stops.has(text.charAt(index))) return index;
  }
  return text.length;
}

/** The host a URL parser makes of `host`, or '' when it makes none. */
function parsedHost(host: string): string {
  try {
    return new URL(`http://${host}/`).hostname;
  } catch {
    return '';
  }
}

/**
 * Plain hosts only, as typed: an upper-case, non-ASCII or numeric host (hex
 * IPv4 included) comes out of a parser rewritten, so blanking a typed value
 * in the reduced host would not blank it where it came from.
 */
function plainHost(authority: string, start: number): Region | null {
  const match = PLAIN_HOST.exec(authority);
  const host = match?.[1] ?? '';
  const lastLabel = host.slice(host.lastIndexOf('.') + 1);
  if (match === null || !LETTER.test(lastLabel)) return null;
  if (parsedHost(host) !== host) return null;
  return { start, end: start + host.length };
}

/** `null` when the span is not a web URL with a host in its authority. */
export function webRegions(text: string, span: UrlSpan): WebRegions | null {
  const url = text.slice(span.start, span.end);
  const separator = url.indexOf(SCHEME_SEPARATOR);
  if (!WEB_SCHEMES.has(url.slice(0, separator).toLowerCase())) return null;
  const authorityStart = separator + SCHEME_SEPARATOR.length;
  const authorityEnd =
    authorityStart + firstOf(url.slice(authorityStart), AUTHORITY_END);
  if (authorityEnd === authorityStart) return null;
  const authority = url.slice(authorityStart, authorityEnd);
  const hostStart = authorityStart + authority.lastIndexOf('@') + 1;
  const pathEnd = authorityEnd + firstOf(url.slice(authorityEnd), PATH_END);
  const at = (index: number): number => span.start + index;
  return {
    userinfo: { start: at(authorityStart), end: at(hostStart) },
    host: plainHost(url.slice(hostStart, authorityEnd), at(hostStart)),
    path: { start: at(authorityEnd), end: at(pathEnd) },
    tail: { start: at(pathEnd), end: span.end },
  };
}
