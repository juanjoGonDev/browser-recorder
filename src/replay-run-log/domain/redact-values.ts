import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import {
  canonicalText,
  canonicalUnits,
  type CanonicalText,
} from './canonical-text.ts';
import {
  createMultiPatternMatcher,
  type Range,
} from './multi-pattern-matcher.ts';
import { MIN_REDACTED_LENGTH, variantsOf } from './value-variants.ts';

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

/** The values of a run log, deduplicated, expanded and folded once. */
export interface PreparedValues {
  /** Every text a typed value can reach a log as, in canonical form. */
  readonly patterns: readonly Uint16Array[];
  /** Their total length: the work of building the matcher. */
  readonly length: number;
}

export function prepareValues(values: readonly string[]): PreparedValues {
  const forms = new Set<string>();
  for (const value of new Set(values)) {
    for (const variant of variantsOf(value)) forms.add(variant);
  }
  const patterns: Uint16Array[] = [];
  let length = 0;
  for (const form of forms) {
    const units = canonicalUnits(form);
    if (units.length < MIN_REDACTED_LENGTH) continue;
    patterns.push(units);
    length += units.length;
  }
  return { patterns, length };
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

/**
 * The ranges of the original text that matches in canonical form cover: a
 * match that ends inside the canonical form of a character covers all of it.
 */
function originalRanges(found: readonly Range[], text: CanonicalText): Range[] {
  const ranges: [number, number][] = [];
  for (const [start, end] of found) {
    const from = text.starts[start] ?? 0;
    const until = text.ends[end - 1] ?? from;
    const last = ranges.at(-1);
    if (last !== undefined && last[1] >= from)
      last[1] = Math.max(last[1], until);
    else ranges.push([from, until]);
  }
  return ranges;
}

const NOTHING_TYPED: ValueRedactor = {
  find: () => [],
  blank: (text) => text,
};

/**
 * Defense in depth for free text (messages, warnings, output tails): a typed
 * value that found its way into one is blanked, whatever its case, both read
 * in canonical form. One automaton is built for the whole run log and has no
 * length limit: a text costs one scan.
 */
export function createRedactor(prepared: PreparedValues): ValueRedactor {
  if (prepared.patterns.length === 0) return NOTHING_TYPED;
  const matcher = createMultiPatternMatcher(prepared.patterns);
  const find = (text: string): readonly Range[] => {
    const canonical = canonicalText(text);
    return originalRanges(matcher.find(canonical.units), canonical);
  };
  return {
    find,
    blank: (text) => blankRanges(text, find(text)),
  };
}

/** The redactor of these typed values, without a budget. */
export function createValueRedactor(values: readonly string[]): ValueRedactor {
  return createRedactor(prepareValues(values));
}
