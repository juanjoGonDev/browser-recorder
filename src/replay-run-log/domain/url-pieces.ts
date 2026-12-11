import { decodeLabel, percentDecode } from './decode-url-piece.ts';
import { findSchemeStart } from './url-spans.ts';

/**
 * One token of a URL as the run log writes it out: a piece (the scheme, a host
 * label, the port, a path segment), which is checked and may be blanked, or
 * fixed separator text.
 */
export interface UrlToken {
  /** As the URL parser serializes it. */
  readonly emitted: string;
  /** As a browser shows it: punycode and percent escapes decoded. */
  readonly decoded: string;
  readonly isPiece: boolean;
}

/** The tokens of a URL; credentials, query and fragment are never among them. */
export interface UrlTokens {
  readonly tokens: readonly UrlToken[];
  /** A URL nested in the path follows the tokens, and is not read. */
  readonly hasNested: boolean;
}

const WEB_SCHEMES = new Set(['http', 'https']);
const ABOUT_SCHEME = 'about';

function piece(emitted: string, decoded = emitted): UrlToken {
  return { emitted, decoded, isPiece: true };
}

function separator(text: string): UrlToken {
  return { emitted: text, decoded: text, isPiece: false };
}

function parse(text: string): URL | null {
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

/** An IPv6 host is one piece; any other host is a piece per label. */
function hostTokens(hostname: string): UrlToken[] {
  if (hostname.startsWith('[')) return [piece(hostname)];
  return hostname
    .split('.')
    .flatMap((label, index) => [
      ...(index === 0 ? [] : [separator('.')]),
      piece(label, decodeLabel(label)),
    ]);
}

/** A `//` that opens an authority with credentials: a URL nested without its scheme. */
const NESTED_AUTHORITY = /\/\/[^/]*@/u;

/** Where the path stops being kept: before a nested URL, or -1 for nowhere. */
function nestedCut(pathname: string): number {
  const scheme = findSchemeStart(pathname, 0);
  const authority = pathname.search(NESTED_AUTHORITY);
  const cuts = [
    scheme === -1 ? -1 : pathname.lastIndexOf('/', scheme) + 1,
    authority === -1 ? -1 : authority + 1,
  ].filter((cut) => cut !== -1);
  return cuts.length === 0 ? -1 : Math.min(...cuts);
}

/** The path up to the segment where a nested URL starts, if one does. */
function keptPath(pathname: string): { path: string; hasNested: boolean } {
  const cut = nestedCut(pathname);
  if (cut === -1) return { path: pathname, hasNested: false };
  return { path: pathname.slice(0, cut), hasNested: true };
}

/** Each segment a piece, a slash between two; `isRooted` paths start with one. */
function pathTokens(path: string, isRooted: boolean): UrlToken[] {
  const segments = path.split('/');
  return segments.flatMap((segment, index) => {
    const isFirst = index === 0;
    if (isFirst && isRooted) return [];
    const slash = isFirst ? [] : [separator('/')];
    return [...slash, piece(segment, percentDecode(segment))];
  });
}

function webTokens(url: URL, scheme: string): UrlTokens {
  const { path, hasNested } = keptPath(url.pathname);
  const port = url.port === '' ? [] : [separator(':'), piece(url.port)];
  const tokens = [
    piece(scheme),
    separator('://'),
    ...hostTokens(url.hostname),
    ...port,
    ...pathTokens(path, true),
  ];
  return { tokens, hasNested };
}

function aboutTokens(url: URL): UrlTokens {
  const { path, hasNested } = keptPath(url.pathname);
  const tokens = [
    piece(ABOUT_SCHEME),
    separator(':'),
    ...pathTokens(path, false),
  ];
  return { tokens, hasNested };
}

/**
 * What the run log may keep of a URL, read by the WHATWG parser: scheme, host
 * labels, port and path segments of a web URL; the path of an `about:` URL;
 * the scheme alone of any other, whose rest can be an inline payload or a
 * local path. `null` when the text does not parse.
 */
export function urlTokensOf(text: string): UrlTokens | null {
  const url = parse(text);
  if (url === null) return null;
  const scheme = url.protocol.slice(0, -1);
  if (WEB_SCHEMES.has(scheme)) return webTokens(url, scheme);
  if (scheme === ABOUT_SCHEME) return aboutTokens(url);
  return { tokens: [piece(scheme), separator(':')], hasNested: false };
}
