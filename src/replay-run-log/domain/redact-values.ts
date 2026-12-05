import type { RecordingEvent } from '../../shared/domain/recording-event.ts';

export const REDACTED = '[redacted]';
// Shorter values would also blank ordinary words in a message.
const MIN_REDACTED_LENGTH = 4;

const LINE_BREAK = /\r?\n/u;

function typedBy(event: RecordingEvent): readonly string[] {
  if (event.kind === 'fill') return [event.value];
  if (event.kind === 'select-option') return event.values;
  if (event.kind === 'dialog' && event.promptText !== null) {
    return [event.promptText];
  }
  return [];
}

/** Total: a lone surrogate has no percent form, so it has no variant. */
function encodeComponent(line: string): string {
  try {
    return encodeURIComponent(line);
  } catch {
    return '';
  }
}

/** The way a browser writes the text into a URL path: a space is `%20`, `+` and `@` stay. */
function encodePath(line: string): string {
  const url = new URL('http://host/');
  url.pathname = line;
  return url.pathname.slice(1);
}

/**
 * Free text is matched one line at a time, so each line of a multi-line value
 * is a secret of its own, and a URL may carry the percent-encoded form.
 */
function variantsOf(value: string): readonly string[] {
  const lines = value.split(LINE_BREAK);
  const encoded = lines.flatMap((line) => [
    encodeComponent(line),
    encodePath(line),
  ]);
  return [...new Set([value, ...lines, ...encoded])].filter(
    (variant) => variant !== '',
  );
}

/** The values a recording types: what must never appear in a log. */
export function collectTypedValues(
  events: readonly RecordingEvent[],
): readonly string[] {
  return events
    .flatMap(typedBy)
    .flatMap(variantsOf)
    .filter((value) => value !== '');
}

/** Blanks every typed value found in a text. */
export type ValueRedactor = (text: string) => string;

const PREFIX_LENGTH = MIN_REDACTED_LENGTH;

/** Letters the case folding of a regex equates with another lowercase one. */
const FOLDED_LETTERS: Readonly<Record<string, string>> = { ſ: 's', ς: 'σ' };

/**
 * Folds case code point by code point and keeps a letter whose lowercase form
 * has another length, so a position in the folded text is a position in the
 * original one.
 */
function foldCase(text: string): string {
  let folded = '';
  for (const character of text) {
    const lower = character.toLowerCase();
    const isSameLength = lower.length === character.length;
    folded += isSameLength ? (FOLDED_LETTERS[lower] ?? lower) : character;
  }
  return folded;
}

/** Secrets grouped by their first characters, the longest of a group first. */
function indexByPrefix(values: readonly string[]): Map<string, string[]> {
  const secrets = new Set(
    values.filter((value) => value.length >= MIN_REDACTED_LENGTH).map(foldCase),
  );
  const buckets = new Map<string, string[]>();
  for (const secret of secrets) {
    const key = secret.slice(0, PREFIX_LENGTH);
    buckets.set(key, [...(buckets.get(key) ?? []), secret]);
  }
  for (const bucket of buckets.values()) {
    bucket.sort((first, second) => second.length - first.length);
  }
  return buckets;
}

type Span = readonly [start: number, end: number];

function findSpans(
  folded: string,
  buckets: ReadonlyMap<string, readonly string[]>,
): Span[] {
  const spans: Span[] = [];
  const last = folded.length - PREFIX_LENGTH;
  for (let start = 0; start <= last; start += 1) {
    const bucket = buckets.get(folded.slice(start, start + PREFIX_LENGTH));
    const hit = bucket?.find((secret) => folded.startsWith(secret, start));
    if (hit !== undefined) spans.push([start, start + hit.length]);
  }
  return spans;
}

/** Spans are in start order; overlapping or touching ones become one. */
function mergeSpans(spans: readonly Span[]): Span[] {
  const merged: [number, number][] = [];
  for (const [start, end] of spans) {
    const previous = merged.at(-1);
    if (previous !== undefined && start <= previous[1]) {
      previous[1] = Math.max(previous[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

/** No half of a value is left: overlapping matches are blanked as one. */
function blank(text: string, spans: readonly Span[]): string {
  let result = '';
  let copiedUntil = 0;
  for (const [start, end] of mergeSpans(spans)) {
    result += text.slice(copiedUntil, start) + REDACTED;
    copiedUntil = end;
  }
  return result + text.slice(copiedUntil);
}

/**
 * Defense in depth for free text (messages, warnings, output tails, URLs): a
 * typed value that found its way into one is blanked, whatever its case, since
 * a URL parser lowercases the scheme and the host. The matcher is built once
 * and has no length limit: each text is scanned once against an index of the
 * values' first characters, and the longest value at a position wins.
 */
export function createValueRedactor(values: readonly string[]): ValueRedactor {
  const buckets = indexByPrefix(values);
  if (buckets.size === 0) return (text) => text;
  return (text) => {
    const spans = findSpans(foldCase(text), buckets);
    return spans.length === 0 ? text : blank(text, spans);
  };
}
