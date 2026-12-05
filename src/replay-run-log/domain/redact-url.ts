import { canonicalUnits } from './canonical-text.ts';
import { GRAM_LENGTH, type GramIndex } from './gram-index.ts';
import { urlTokensOf, type UrlToken } from './url-pieces.ts';

/** Text the URL keeps, or a marker where a piece or a nested URL was. */
export type UrlPart =
  { readonly text: string } | { readonly marker: 'redacted' | 'url' };

/**
 * A longer URL is written as a marker without being read: percent-encoding
 * can make a URL nine times longer, and a log only needs where a page was.
 */
export const MAX_URL_LENGTH = 4096;
/** The scheme is the first token of every URL. */
const SCHEME_TOKEN = 0;
const REDACTED_PART: UrlPart = { marker: 'redacted' };
const URL_PART: UrlPart = { marker: 'url' };

/** The tokens written one after the other in canonical form, each unit with its token. */
interface View {
  readonly units: Uint16Array;
  readonly owners: Int32Array;
}

function viewOf(tokens: readonly UrlToken[], isDecoded: boolean): View {
  const texts = tokens.map((token) =>
    canonicalUnits(isDecoded ? token.decoded : token.emitted),
  );
  const length = texts.reduce((sum, units) => sum + units.length, 0);
  const units = new Uint16Array(length);
  const owners = new Int32Array(length);
  let at = 0;
  texts.forEach((text, owner) => {
    units.set(text, at);
    owners.fill(owner, at, at + text.length);
    at += text.length;
  });
  return { units, owners };
}

/**
 * Adds to `blanked` every piece a run of a typed value touches; `false` when
 * such a run touches separators only, so no piece can be blanked for it.
 */
function blankRuns(
  tokens: readonly UrlToken[],
  view: View,
  context: { readonly grams: GramIndex; readonly blanked: Set<number> },
): boolean {
  for (let at = 0; at + GRAM_LENGTH <= view.units.length; at += 1) {
    if (!context.grams.has(view.units, at)) continue;
    const owners = view.owners.subarray(at, at + GRAM_LENGTH);
    const pieces = [...owners].filter((owner) => tokens[owner]?.isPiece);
    if (pieces.length === 0) return false;
    for (const owner of pieces) context.blanked.add(owner);
  }
  return true;
}

/** The pieces to blank, checked as written and as shown; `null` for none safe. */
function blankedPieces(
  tokens: readonly UrlToken[],
  grams: GramIndex,
): Set<number> | null {
  const blanked = new Set<number>();
  for (const isDecoded of [false, true]) {
    const view = viewOf(tokens, isDecoded);
    if (!blankRuns(tokens, view, { grams, blanked })) return null;
  }
  return blanked.has(SCHEME_TOKEN) ? null : blanked;
}

/**
 * A URL rebuilt from its pieces, each kept only when it shares no run of
 * `GRAM_LENGTH` characters with a typed value, compared in canonical form as
 * it is written and as a browser shows it. Every character written was
 * checked in the form it is written in, so no parser rewrite (a trimmed
 * space, a dropped port, a lower-cased or IDNA host, a resolved dot segment)
 * can hide a value. `null` when the URL does not parse or its scheme shares
 * a run, or the URL is longer than `MAX_URL_LENGTH`: the caller writes a
 * marker for all of it.
 */
export function redactUrl(text: string, grams: GramIndex): UrlPart[] | null {
  if (text.length > MAX_URL_LENGTH) return null;
  const parsed = urlTokensOf(text);
  if (parsed === null) return null;
  const blanked = blankedPieces(parsed.tokens, grams);
  if (blanked === null) return null;
  const parts = parsed.tokens.map((token, index): UrlPart =>
    blanked.has(index) ? REDACTED_PART : { text: token.emitted },
  );
  return parsed.hasNested ? [...parts, URL_PART] : parts;
}
