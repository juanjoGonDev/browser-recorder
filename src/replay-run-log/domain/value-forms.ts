import { reduceUrl } from '../../shared/domain/reduce-url.ts';
import { reduceUrlText } from './reduce-nested-url.ts';
import { findUrlSpans } from './url-spans.ts';

const CREDENTIALS_END = '@';
/** The slash a parser adds to a URL with no path is not part of what was typed. */
const ORIGIN_ONLY_SLASH = /^([a-z]+:\/\/[^/]*)\/$/iu;

const WEB_URL = /^https?:\/\//iu;

/**
 * A reduced web URL without the slash a parser adds; nothing for any other
 * scheme, which reduces to its bare name, a word too common to blank.
 */
function reducedWebForm(reduced: string): string {
  return WEB_URL.test(reduced) ? reduced.replace(ORIGIN_ONLY_SLASH, '$1') : '';
}

/** Where a reduction cuts the text at `character`, its query or fragment mark. */
function cutAt(text: string, character: string): number {
  const index = text.indexOf(character);
  return index === -1 ? text.length : index;
}

/**
 * What a reduction keeps of a text that sits in a URL: the part before a
 * query or a fragment, and of that the part after the credentials.
 */
function keptParts(text: string): readonly string[] {
  const head = text.slice(0, Math.min(cutAt(text, '?'), cutAt(text, '#')));
  const at = head.lastIndexOf(CREDENTIALS_END);
  return at === -1 ? [head] : [head, head.slice(at + 1)];
}

/** A URL reduced as a script prints it and as the run log does; web URLs only. */
export function parsedUrlForms(url: string): readonly string[] {
  return [reducedWebForm(reduceUrl(url)), reducedWebForm(reduceUrlText(url))];
}

/**
 * Each URL inside the text, whole and reduced, and the whole text reduced: a
 * browser keeps the punctuation a URL span leaves out (`https://grüße)` has
 * the host `xn--gre)-wna7o`).
 */
function urlForms(text: string): readonly string[] {
  if (!text.includes('://')) return [];
  const inside = findUrlSpans(text).flatMap(({ start, end }) => {
    const url = text.slice(start, end);
    return [url, ...parsedUrlForms(url)];
  });
  return [...inside, ...parsedUrlForms(text)];
}

/** A host is at most this long, so a longer value has no host form. */
export const MAX_HOST_FORM_UNITS = 253;
/**
 * The most characters an IDNA form spends on one code unit (`é` is
 * `xn--9ca`); a longer form comes from a compatibility mapping and is not kept.
 */
export const HOST_FORM_UNIT_COST = 8;
const NON_ASCII = /[^\u0000-\u007f]/u;
/** The only hosts whose labels the run log blanks in place. */
const PLAIN_HOST = /^[a-z0-9.-]+$/u;
const PLACEHOLDER_HOST = 'host.invalid';
/** One URL whose host is set again and again. */
const HOST_WRITER = new URL(`http://${PLACEHOLDER_HOST}/`);

/**
 * How a browser writes a short non-ASCII value that is a host or a label of
 * one: its IDNA form (`xn--…`), when that is a plain host; nothing otherwise.
 */
export function hostFormOf(value: string): string {
  if (value.length > MAX_HOST_FORM_UNITS || !NON_ASCII.test(value)) return '';
  HOST_WRITER.hostname = PLACEHOLDER_HOST;
  HOST_WRITER.hostname = value;
  const host = HOST_WRITER.hostname;
  const isKept =
    host !== PLACEHOLDER_HOST &&
    PLAIN_HOST.test(host) &&
    host.length <= HOST_FORM_UNIT_COST * value.length;
  return isKept ? host : '';
}

/**
 * The texts a typed text can reach a log as before any encoding: itself, what
 * a URL reduction leaves of it when it sits in a URL that arrives already
 * reduced, and every URL inside it with its reduced forms. Some may be empty.
 */
export function formsOf(text: string): readonly string[] {
  return [text, ...keptParts(text), ...urlForms(text)];
}
