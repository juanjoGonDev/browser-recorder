import { reduceUrl } from '../../shared/domain/reduce-url.ts';
import { reduceUrlText } from './reduce-nested-url.ts';
import { findUrlSpans } from './url-spans.ts';

/** Where a reduction cuts a URL: it drops the query and the fragment. */
const QUERY_OR_FRAGMENT = /[?#]/u;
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

/**
 * What a reduction keeps of a text that sits in a URL: the part before a
 * query or a fragment, and of that the part after the credentials.
 */
function keptParts(text: string): readonly string[] {
  const head = text.split(QUERY_OR_FRAGMENT, 1)[0] ?? '';
  const at = head.lastIndexOf(CREDENTIALS_END);
  return at === -1 ? [head] : [head, head.slice(at + 1)];
}

/**
 * Each URL inside the text, whole, reduced as a script prints it and reduced
 * with its nested URLs as the run log does.
 */
function urlForms(text: string): readonly string[] {
  if (!text.includes('://')) return [];
  return findUrlSpans(text).flatMap(({ start, end }) => {
    const url = text.slice(start, end);
    return [
      url,
      reducedWebForm(reduceUrl(url)),
      reducedWebForm(reduceUrlText(url)),
    ];
  });
}

/** A host is at most this long, so a longer text has no host form. */
const MAX_HOST_LENGTH = 253;
const NON_ASCII = /[^\u0000-\u007f]/u;
/** One URL whose host is set again and again. */
const HOST_WRITER = new URL('http://host.invalid/');

/**
 * How a browser writes a non-ASCII text that is a host or a label of one:
 * its IDNA form (`xn--…`); nothing for any other text.
 */
function hostForm(text: string): string {
  if (text.length > MAX_HOST_LENGTH || !NON_ASCII.test(text)) return '';
  HOST_WRITER.hostname = 'host.invalid';
  HOST_WRITER.hostname = text;
  const host = HOST_WRITER.hostname;
  return host === 'host.invalid' ? '' : host;
}

/**
 * The texts a typed text can reach a log as before any encoding: itself, what
 * a URL reduction leaves of it when it sits in a URL that arrives already
 * reduced, every URL inside it with its reduced forms, and its IDNA form.
 * Some may be empty.
 */
export function formsOf(text: string): readonly string[] {
  return [text, ...keptParts(text), ...urlForms(text), hostForm(text)];
}
