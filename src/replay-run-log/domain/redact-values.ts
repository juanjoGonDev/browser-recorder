import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import type { FillValue } from '../../shared/domain/recording-inputs.ts';
import { parseTemplate } from '../../shared/domain/text-template.ts';
import {
  canonicalText,
  canonicalUnits,
  type CanonicalText,
} from './canonical-text.ts';
import { createGramIndex, type GramIndex } from './gram-index.ts';
import {
  createMultiPatternMatcher,
  type Range,
} from './multi-pattern-matcher.ts';
import {
  MIN_REDACTED_LENGTH,
  MIN_SUPPLIED_LENGTH,
  gramTextsOf,
  variantsOf,
} from './value-variants.ts';

export type { Range } from './multi-pattern-matcher.ts';

export const REDACTED = '[redacted]';

/** The text a template types itself; its placeholders are supplied inputs. */
function literalsOf(text: string): readonly string[] {
  const parsed = parseTemplate(text);
  if (parsed.kind === 'invalid') return [text];
  return parsed.parts.flatMap((part) =>
    part.kind === 'text' ? [part.text] : [],
  );
}

// A bound fill types a supplied value: the run passes its inputs apart.
function typedByFill(value: FillValue): readonly string[] {
  if (typeof value === 'string') return [value];
  return value.kind === 'template' ? literalsOf(value.text) : [];
}

function typedBy(event: RecordingEvent): readonly string[] {
  if (event.kind === 'fill') return typedByFill(event.value);
  if (event.kind === 'pick-first') {
    return event.action.kind === 'fill' ? typedByFill(event.action.value) : [];
  }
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
  /** Every text a typed value can reach free text as, in canonical form. */
  readonly patterns: readonly Uint16Array[];
  /** The typed values whose runs no URL piece may share, in canonical form. */
  readonly grams: readonly Uint16Array[];
  /** The supplied values of exactly three units, for the pieces of a URL. */
  readonly shorts: readonly Uint16Array[];
  /** Their total length: the work of building the matcher and the index. */
  readonly length: number;
}

/** The canonical forms of `texts`, each once, shorter ones left out. */
function canonicalForms(
  texts: ReadonlySet<string>,
  minLength: number = MIN_REDACTED_LENGTH,
): Uint16Array[] {
  const forms: Uint16Array[] = [];
  for (const text of texts) {
    const units = canonicalUnits(text);
    if (units.length >= minLength) forms.push(units);
  }
  return forms;
}

/** A value set's variants and URL sources, from its own length floor. */
interface Collected {
  readonly variants: Set<string>;
  readonly sources: Set<string>;
}

function collect(values: readonly string[], minLength: number): Collected {
  const variants = new Set<string>();
  const sources = new Set<string>();
  for (const value of new Set(values)) {
    for (const variant of variantsOf(value, minLength)) variants.add(variant);
    for (const source of gramTextsOf(value, minLength)) sources.add(source);
  }
  return { variants, sources };
}

/**
 * `typed` are the values a recording types (four characters at least);
 * `supplied` the string inputs of the run, kept from three: a declared
 * secret is no ordinary word.
 */
export function prepareValues(
  typed: readonly string[],
  supplied: readonly string[] = [],
): PreparedValues {
  const recorded = collect(typed, MIN_REDACTED_LENGTH);
  const given = collect(supplied, MIN_SUPPLIED_LENGTH);
  const patterns = [
    ...canonicalForms(recorded.variants),
    ...canonicalForms(given.variants, MIN_SUPPLIED_LENGTH),
  ];
  const grams = [
    ...canonicalForms(recorded.sources),
    ...canonicalForms(given.sources),
  ];
  const shorts = canonicalForms(given.sources, MIN_SUPPLIED_LENGTH).filter(
    (form) => form.length < MIN_REDACTED_LENGTH,
  );
  let length = 0;
  for (const form of [...patterns, ...grams, ...shorts]) length += form.length;
  return { patterns, grams, shorts, length };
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
  /** Every run of 4 characters of a typed value, for the pieces of a URL. */
  readonly grams: GramIndex;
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
  grams: createGramIndex([]),
};

/**
 * Defense in depth for free text (messages, warnings, output tails): a typed
 * value that found its way into one is blanked, whatever its case, both read
 * in canonical form. One automaton is built for the whole run log and has no
 * length limit: a text costs one scan.
 */
export function createRedactor(prepared: PreparedValues): ValueRedactor {
  if (prepared.length === 0) return NOTHING_TYPED;
  const matcher = createMultiPatternMatcher(prepared.patterns);
  const find = (text: string): readonly Range[] => {
    const canonical = canonicalText(text);
    return originalRanges(matcher.find(canonical.units), canonical);
  };
  return {
    find,
    blank: (text) => blankRanges(text, find(text)),
    grams: createGramIndex(prepared.grams, prepared.shorts),
  };
}

/** The redactor of these typed values, without a budget. */
export function createValueRedactor(values: readonly string[]): ValueRedactor {
  return createRedactor(prepareValues(values));
}
