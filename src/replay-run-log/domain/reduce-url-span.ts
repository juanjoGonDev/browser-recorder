import { reduceUrl } from '../../shared/domain/reduce-url.ts';
import { REDACTED, type Range, type ValueRedactor } from './redact-values.ts';
import { webRegions, type Region, type WebRegions } from './url-regions.ts';
import { findSchemeStart, type UrlSpan } from './url-spans.ts';

export const UNREADABLE_URL = '[url]';
const WEB_SCHEME = /^https?:/iu;
const SCHEME_SEPARATOR = '://';
/** A URL nested deeper than this is not read any further. */
const MAX_NESTED_URLS = 8;

/** What a URL span becomes: text, or a marker when nothing of it is safe. */
export type SpanOutcome =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'marker' }
  | { readonly kind: 'blanked' };

const MARKER: SpanOutcome = { kind: 'marker' };
const BLANKED: SpanOutcome = { kind: 'blanked' };

function textOf(text: string): SpanOutcome {
  return text === '' ? MARKER : { kind: 'text', text };
}

/**
 * A URL nested in the path of a web URL keeps its own userinfo through the
 * outer reduction, so every later scheme in the path is reduced as well, down
 * to a fixed depth: what lies deeper is not read.
 */
function reduceNested(reduced: string): string {
  let head = '';
  let current = reduced;
  for (let depth = 0; ; depth += 1) {
    const from = current.indexOf(SCHEME_SEPARATOR) + SCHEME_SEPARATOR.length;
    const nested = findSchemeStart(current, from);
    if (nested === -1) return head + current;
    head += current.slice(0, nested);
    const inner =
      depth < MAX_NESTED_URLS ? reduceUrl(current.slice(nested)) : '';
    if (inner === '') return head + UNREADABLE_URL;
    current = inner;
  }
}

/** The span reduced from its ORIGINAL text; empty when it is not a URL. */
function reduceWhole(spanText: string): string {
  const reduced = reduceUrl(spanText);
  return WEB_SCHEME.test(reduced) ? reduceNested(reduced) : reduced;
}

function isInside(range: Range, region: Region): boolean {
  return range[0] >= region.start && range[1] <= region.end;
}

/** What the hits of a span ask of the reduction. */
interface HitPlan {
  readonly pathHits: readonly Range[];
  readonly isHostHit: boolean;
}

/**
 * Sorts the hits by the part they lie in. A hit in the credentials, query or
 * fragment changes nothing, because the reduction drops those characters; a
 * hit in the path or the host is blanked; any other, such as one in the scheme
 * or the port or one that crosses a boundary, leaves nothing safe to keep.
 */
function planHits(hits: readonly Range[], regions: WebRegions): HitPlan | null {
  const pathHits: Range[] = [];
  let isHostHit = false;
  for (const hit of hits) {
    if (isInside(hit, regions.userinfo) || isInside(hit, regions.tail))
      continue;
    if (regions.host !== null && isInside(hit, regions.host)) isHostHit = true;
    else if (isInside(hit, regions.path)) pathHits.push(hit);
    else return null;
  }
  return { pathHits, isHostHit };
}

/**
 * The span's text with its path hits blanked; offsets are of the whole text.
 * A hit that starts at a slash keeps it, so the path stays a path.
 */
function blankPath(text: string, span: UrlSpan, plan: HitPlan): string {
  let result = '';
  let copiedUntil = span.start;
  for (const [start, end] of plan.pathHits) {
    const slash = text.charAt(start) === '/' ? '/' : '';
    result += text.slice(copiedUntil, start) + slash + REDACTED;
    copiedUntil = end;
  }
  return result + text.slice(copiedUntil, span.end);
}

export interface SpanContext {
  readonly text: string;
  readonly span: UrlSpan;
  /** The secret ranges that overlap the span. */
  readonly hits: readonly Range[];
  readonly redactor: ValueRedactor;
}

function isCovered(hits: readonly Range[], span: UrlSpan): boolean {
  return hits.some(([start, end]) => start <= span.start && end >= span.end);
}

function hasNestedUrl(spanText: string): boolean {
  const from = spanText.indexOf(SCHEME_SEPARATOR) + SCHEME_SEPARATOR.length;
  return findSchemeStart(spanText, from) !== -1;
}

function reduceHit(context: SpanContext): SpanOutcome {
  const { text, span, hits, redactor } = context;
  const regions = webRegions(text, span);
  const plan = regions === null ? null : planHits(hits, regions);
  if (plan === null) return MARKER;
  const isRewritten = plan.pathHits.length > 0 || plan.isHostHit;
  const spanText = text.slice(span.start, span.end);
  if (isRewritten && hasNestedUrl(spanText)) return MARKER;
  const reduced = reduceWhole(blankPath(text, span, plan));
  return textOf(plan.isHostHit ? redactor.blank(reduced) : reduced);
}

/**
 * The URL span reduced from the ORIGINAL text, and never with a character a
 * secret range covers: a span a range covers is blanked with it, a range in
 * the path or the host label is blanked and the rest is kept, and a range
 * anywhere else leaves only a marker.
 */
export function reduceSpan(context: SpanContext): SpanOutcome {
  if (context.hits.length === 0) {
    const { text, span } = context;
    return textOf(reduceWhole(text.slice(span.start, span.end)));
  }
  return isCovered(context.hits, context.span) ? BLANKED : reduceHit(context);
}
