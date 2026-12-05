import { sanitize } from '../../shared/domain/terminal-text.ts';
import { CONTEXT_LENGTH, MAX_URL_LENGTH, redactUrl } from './redact-url.ts';
import {
  REDACTED,
  blankRanges,
  type Range,
  type ValueRedactor,
} from './redact-values.ts';
import { findUrlSpans, type UrlSpan } from './url-spans.ts';

export const UNREADABLE_URL = '[url]';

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
  private isAfterBlank = false;

  literal(piece: string): void {
    if (piece === '') return;
    const safe = CONTROL_CHARACTER.test(piece) ? sanitize(piece) : piece;
    this.text += safe.replaceAll(MARK_CHARACTERS, REPLACEMENT_CHARACTER);
    this.isAfterBlank = false;
  }

  /** Blanks may follow each other; they are written as one marker. */
  blank(): void {
    if (!this.isAfterBlank) this.text += REDACTED_MARK;
    this.isAfterBlank = true;
  }

  urlMarker(): void {
    this.text += URL_MARK;
    this.isAfterBlank = false;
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

interface Rebuild {
  readonly text: string;
  readonly redactor: ValueRedactor;
  readonly ranges: RangeCursor;
  readonly builder: TextBuilder;
}

function copyGap(context: Rebuild, gap: Range): void {
  const { text, builder } = context;
  if (gap[0] >= gap[1]) return;
  let position = gap[0];
  for (const [start, end] of context.ranges.overlapping(gap[0], gap[1])) {
    builder.literal(text.slice(position, Math.max(start, gap[0])));
    builder.blank();
    position = Math.min(end, gap[1]);
  }
  builder.literal(text.slice(position, gap[1]));
}

function isCovered(hits: readonly Range[], span: UrlSpan): boolean {
  return hits.some(([start, end]) => start <= span.start && end >= span.end);
}

/**
 * A URL a typed value covers is blanked with it; any other is rebuilt piece
 * by piece (`redactUrl`), or is a marker when nothing of it is safe.
 */
function copySpan(context: Rebuild, span: UrlSpan): void {
  const { text, builder } = context;
  if (isCovered(context.ranges.overlapping(span.start, span.end), span)) {
    builder.blank();
    return;
  }
  const parts = redactUrl(
    text.slice(span.start, span.end),
    context.redactor.grams,
    {
      before: text.slice(Math.max(0, span.start - CONTEXT_LENGTH), span.start),
      after: text.slice(span.end, span.end + CONTEXT_LENGTH),
    },
  );
  if (parts === null) {
    builder.urlMarker();
    return;
  }
  for (const part of parts) {
    if ('text' in part) builder.literal(part.text);
    else if (part.marker === 'redacted') builder.blank();
    else builder.urlMarker();
  }
}

/**
 * The text rebuilt from the original: outside URLs the secret ranges are
 * blanked, and a URL is rebuilt from the pieces of its original text.
 */
function rebuild(
  text: string,
  spans: readonly UrlSpan[],
  redactor: ValueRedactor,
): string {
  const ranges = new RangeCursor(redactor.find(text));
  const context: Rebuild = {
    text,
    redactor,
    ranges,
    builder: new TextBuilder(),
  };
  let position = 0;
  for (const span of spans) {
    copyGap(context, [position, span.start]);
    copySpan(context, span);
    position = span.end;
  }
  copyGap(context, [position, text.length]);
  return context.builder.result();
}

function decodeMarks(text: string): string {
  return text
    .replaceAll(REDACTED_MARK, REDACTED)
    .replaceAll(URL_MARK, UNREADABLE_URL);
}

/** The rule both cleaners share; a last scan blanks what the rebuild made of the rest. */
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
 * step's address), cleaned by the same rule with the whole URL as its span:
 * a scheme without `://` is read too, and text that is no URL, or a URL past
 * the length cap, is a marker. A `label` written before it (a step's page
 * tag) is read with it as one text.
 */
export function cleanLogUrl(
  url: string,
  redactor: ValueRedactor,
  label = '',
): string {
  if (url.length > MAX_URL_LENGTH) {
    return cleanLogText(label, redactor) + UNREADABLE_URL;
  }
  const text = label + url;
  const spans = url === '' ? [] : [{ start: label.length, end: text.length }];
  return cleanSpans(text, spans, redactor);
}
