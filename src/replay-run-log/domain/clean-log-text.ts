import { sanitize } from '../../shared/domain/terminal-text.ts';
import { UNREADABLE_URL } from './reduce-nested-url.ts';
import { reduceSpan } from './reduce-url-span.ts';
import {
  REDACTED,
  blankRanges,
  type Range,
  type ValueRedactor,
} from './redact-values.ts';
import { findUrlSpans, type UrlSpan } from './url-spans.ts';

/**
 * Markers stand in the text being built as single private-use characters, so
 * the final scan never reads a marker as part of a typed value.
 */
const REDACTED_MARK = String.fromCharCode(0xe000);
const URL_MARK = String.fromCharCode(0xe001);
const MARK_CHARACTERS = new RegExp(`[${REDACTED_MARK}${URL_MARK}]`, 'gu');
const REPLACEMENT_CHARACTER = String.fromCharCode(0xfffd);
/** The characters `sanitize` replaces; testing first spares most texts a copy. */
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f-\u009f]/u;

/** The text being built from pieces of the original and markers. */
class TextBuilder {
  private text = '';
  private blankedUntil = -1;

  literal(piece: string): void {
    if (piece === '') return;
    const safe = CONTROL_CHARACTER.test(piece) ? sanitize(piece) : piece;
    this.text += safe.replaceAll(MARK_CHARACTERS, REPLACEMENT_CHARACTER);
    this.blankedUntil = -1;
  }

  /** Blanks `[start, end)` of the original; touching blanks are one marker. */
  blank(start: number, end: number): void {
    if (start !== this.blankedUntil) this.text += REDACTED_MARK;
    this.blankedUntil = end;
  }

  urlMarker(): void {
    this.text += URL_MARK;
    this.blankedUntil = -1;
  }

  result(): string {
    return this.text;
  }
}

/** Walks the sorted secret ranges once, as the spans and gaps of a text go by. */
class RangeCursor {
  private next = 0;
  private readonly ranges: readonly Range[];

  constructor(ranges: readonly Range[]) {
    this.ranges = ranges;
  }

  /** The ranges that overlap `[from, to)`, whole; `from` never decreases. */
  overlapping(from: number, to: number): Range[] {
    while (
      this.next < this.ranges.length &&
      (this.ranges[this.next]?.[1] ?? 0) <= from
    ) {
      this.next += 1;
    }
    const found: Range[] = [];
    for (let index = this.next; index < this.ranges.length; index += 1) {
      const range = this.ranges[index];
      if (range === undefined || range[0] >= to) break;
      found.push(range);
    }
    return found;
  }
}

function copyGap(
  text: string,
  gap: Range,
  cursor: { ranges: RangeCursor; builder: TextBuilder },
): void {
  if (gap[0] >= gap[1]) return;
  let position = gap[0];
  for (const [start, end] of cursor.ranges.overlapping(gap[0], gap[1])) {
    const from = Math.max(start, gap[0]);
    cursor.builder.literal(text.slice(position, from));
    const until = Math.min(end, gap[1]);
    cursor.builder.blank(from, until);
    position = until;
  }
  cursor.builder.literal(text.slice(position, gap[1]));
}

function copySpan(
  context: {
    readonly text: string;
    readonly redactor: ValueRedactor;
    readonly ranges: RangeCursor;
    readonly builder: TextBuilder;
  },
  span: UrlSpan,
): void {
  const { text, redactor, builder } = context;
  const hits = context.ranges.overlapping(span.start, span.end);
  const outcome = reduceSpan({ text, span, hits, redactor });
  if (outcome.kind === 'blanked') builder.blank(span.start, span.end);
  else if (outcome.kind === 'marker') builder.urlMarker();
  else builder.literal(outcome.text);
}

/**
 * The text rebuilt from the original: outside URLs the secret ranges are
 * blanked, and a URL is reduced from its original characters.
 */
function rebuild(
  text: string,
  spans: readonly UrlSpan[],
  redactor: ValueRedactor,
): string {
  const ranges = new RangeCursor(redactor.find(text));
  const builder = new TextBuilder();
  let position = 0;
  for (const span of spans) {
    copyGap(text, [position, span.start], { ranges, builder });
    copySpan({ text, redactor, ranges, builder }, span);
    position = span.end;
  }
  copyGap(text, [position, text.length], { ranges, builder });
  return builder.result();
}

function decodeMarks(text: string): string {
  return text
    .replaceAll(REDACTED_MARK, REDACTED)
    .replaceAll(URL_MARK, UNREADABLE_URL);
}

/** The rule both cleaners share; a last scan blanks what a reduction made of the rest. */
function cleanSpans(
  text: string,
  spans: readonly UrlSpan[],
  redactor: ValueRedactor,
): string {
  const built = rebuild(text, spans, redactor);
  return decodeMarks(blankRanges(built, redactor.find(built)));
}

/**
 * Free text from a script or the engine can quote a URL with a token in it or
 * a value the recording typed. Typed values are found in the ORIGINAL text and
 * so are URLs; the result never holds a character a typed value covers.
 */
export function cleanLogText(text: string, redactor: ValueRedactor): string {
  return cleanSpans(text, findUrlSpans(text), redactor);
}

/**
 * A field that holds one URL as it came (a navigation, a request, a block, a
 * step's address), cleaned by the same rule with the whole field as its span:
 * a scheme without `://` is reduced too, and text that is no URL is a marker.
 */
export function cleanLogUrl(url: string, redactor: ValueRedactor): string {
  const spans = url === '' ? [] : [{ start: 0, end: url.length }];
  return cleanSpans(url, spans, redactor);
}
