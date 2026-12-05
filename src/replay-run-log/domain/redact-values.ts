import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import { foldToUnits } from './fold-case.ts';
import {
  createMultiPatternMatcher,
  type Range,
} from './multi-pattern-matcher.ts';
import { variantsOf } from './value-variants.ts';

export type { Range } from './multi-pattern-matcher.ts';

export const REDACTED = '[redacted]';

function typedBy(event: RecordingEvent): readonly string[] {
  if (event.kind === 'fill') return [event.value];
  if (event.kind === 'select-option') return event.values;
  if (event.kind === 'dialog' && event.promptText !== null) {
    return [event.promptText];
  }
  return [];
}

/** The values a recording types: what must never appear in a log. */
export function collectTypedValues(
  events: readonly RecordingEvent[],
): readonly string[] {
  return events.flatMap(typedBy).filter((value) => value !== '');
}

/** The values of a run log, deduplicated and expanded once. */
export interface PreparedValues {
  /** Every text a typed value can reach a log as, each once. */
  readonly patterns: readonly string[];
  /** Their total length: the work of building the matcher. */
  readonly length: number;
}

export function prepareValues(values: readonly string[]): PreparedValues {
  const patterns = new Set<string>();
  for (const value of new Set(values)) {
    for (const variant of variantsOf(value)) patterns.add(variant);
  }
  let length = 0;
  for (const pattern of patterns) length += pattern.length;
  return { patterns: [...patterns], length };
}

/** Finds and blanks the typed values of a run log. */
export interface ValueRedactor {
  /**
   * Where the text holds a typed value, in any case, as sorted ranges of the
   * ORIGINAL text; overlapping and touching ones are one.
   */
  find(text: string): readonly Range[];
  /** The text with every typed value blanked. */
  blank(text: string): string;
}

/** No half of a value is left: overlapping matches are blanked as one. */
export function blankRanges(text: string, ranges: readonly Range[]): string {
  let result = '';
  let copiedUntil = 0;
  for (const [start, end] of ranges) {
    result += text.slice(copiedUntil, start) + REDACTED;
    copiedUntil = end;
  }
  return result + text.slice(copiedUntil);
}

/** Never part of a pattern long enough to keep, and never half of a surrogate pair. */
const SEPARATOR = '\u0000';

/**
 * Every pattern folded in one pass over one buffer: a buffer each costs more
 * than folding does when there are many short values.
 */
function foldAll(patterns: readonly string[]): Uint16Array[] {
  const folded = foldToUnits(patterns.join(SEPARATOR));
  const views: Uint16Array[] = [];
  let start = 0;
  for (const pattern of patterns) {
    views.push(folded.subarray(start, start + pattern.length));
    start += pattern.length + SEPARATOR.length;
  }
  return views;
}

const NOTHING_TYPED: ValueRedactor = {
  find: () => [],
  blank: (text) => text,
};

/**
 * Defense in depth for free text (messages, warnings, output tails, URLs): a
 * typed value that found its way into one is blanked, whatever its case, since
 * a URL parser lowercases the scheme and the host. One automaton is built for
 * the whole run log and has no length limit: a text costs one scan.
 */
export function createRedactor(prepared: PreparedValues): ValueRedactor {
  if (prepared.patterns.length === 0) return NOTHING_TYPED;
  const matcher = createMultiPatternMatcher(foldAll(prepared.patterns));
  const find = (text: string): readonly Range[] =>
    matcher.find(foldToUnits(text));
  return {
    find,
    blank: (text) => blankRanges(text, find(text)),
  };
}

/** The redactor of these typed values, without a budget. */
export function createValueRedactor(values: readonly string[]): ValueRedactor {
  return createRedactor(prepareValues(values));
}
