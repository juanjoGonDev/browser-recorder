import {
  canonicalLengthOf,
  canonicalLengthOfCodePoint,
} from './canonical-text.ts';
import { MAX_URL_LENGTH } from './redact-url.ts';
import { MIN_REDACTED_LENGTH } from './value-variants.ts';

/*
 * An upper bound of the canonical units `prepareValues` makes of a value (its
 * variants for free text and its runs for URL pieces), read from the value in
 * one pass and without building any of them, so a run too large to redact in
 * time is found before that work is done.
 */

const ASCII_LIMIT = 0x80;
const TWO_BYTE_LIMIT = 0x800;
const BASIC_PLANE = 0x10000;
const LINE_FEED = 0x0a;
const CARRIAGE_RETURN = 0x0d;
const PERCENT = 0x25;
/** The code points `String.prototype.trim` drops, line breaks aside. */
const WHITESPACE = new Set([
  0x09, 0x0b, 0x0c, 0x0d, 0x20, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003,
  0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029,
  0x202f, 0x205f, 0x3000, 0xfeff,
]);
/** Characters of `%XX` per UTF-8 byte. */
const ESCAPE = 3;
const TWO_BYTE_ESCAPES = 2 * ESCAPE;
const THREE_BYTE_ESCAPES = 3 * ESCAPE;
/** A surrogate pair is four bytes, two of them per code unit. */
const PAIR_UNIT_ESCAPES = 2 * ESCAPE;
/**
 * A value with a percent escape is indexed decoded too; a decoded character
 * folds to at most twice the escapes it was written with.
 */
const DECODED_GRAM_FACTOR = 3;
/**
 * What one text costs beyond its characters: its variants are built, folded
 * and added to the matcher one by one, which a short text pays many times
 * over its length.
 */
export const TEXT_WORK = 48;
/** What one URL costs beyond its characters: it is parsed and rebuilt. */
export const URL_WORK = 128;
/**
 * A text is read in canonical form twice (the scan, then the final pass), and
 * a URL is written out percent-encoded, then checked and scanned again.
 */
const READS = 2;
const SCHEME_SEPARATOR = '://';
/**
 * Whitespace around the value or one of its lines (before a `\n` or a
 * `\r\n`, or after a `\n`): those texts are matched trimmed too.
 */
const EDGE_SPACE = /^\s|\s$|[^\S\r\n]\n|\s\r\n|\n(?!\r\n)[^\S\n]/u;

const UNRESERVED = /[A-Za-z0-9\-_.!~*'()]/u;
const PATH_ESCAPED = /[\u0000-\u0008\u000b\u000c\u000e-\u001f "#<>?`{}\u007f]/u;
const PATH_REWRITTEN = /[/\\\t\n\r]/u;
const PATH_DIFFERS_FROM_COMPONENT = /[\t\n\r$%&+,/:;=@[\\\]^|]/u;

/** What one ASCII character adds: its percent-encoded and path-encoded lengths. */
interface AsciiCost {
  readonly component: number;
  readonly path: number;
  readonly isPathRewritten: boolean;
  readonly isPathDifferent: boolean;
}

const ASCII_COSTS: readonly AsciiCost[] = Array.from(
  { length: ASCII_LIMIT },
  (_, code) => {
    const character = String.fromCharCode(code);
    return {
      component: UNRESERVED.test(character) ? 1 : ESCAPE,
      path: PATH_ESCAPED.test(character) ? ESCAPE : 1,
      isPathRewritten: PATH_REWRITTEN.test(character),
      isPathDifferent: PATH_DIFFERS_FROM_COMPONENT.test(character),
    };
  },
);

function isHighSurrogate(unit: number): boolean {
  return unit >= 0xd800 && unit <= 0xdbff;
}

function isLowSurrogate(unit: number): boolean {
  return unit >= 0xdc00 && unit <= 0xdfff;
}

/** A `\n`, or the `\r` of a `\r\n`. */
function isLineBreakAt(code: number, text: string, index: number): boolean {
  return (
    code === LINE_FEED ||
    (code === CARRIAGE_RETURN && text.charCodeAt(index + 1) === LINE_FEED)
  );
}

/** What a form of the value is made of, line breaks left out. */
interface FormTotals {
  readonly length: number;
  readonly canonical: number;
  readonly component: number;
  readonly path: number;
  readonly isPathRewritten: boolean;
  readonly isPathDifferent: boolean;
}

/** The totals of one value that the bound is made of. */
class ValueTally implements FormTotals {
  length = 0;
  canonical = 0;
  component = 0;
  path = 0;
  isPathRewritten = false;
  isPathDifferent = false;
  hasPercent = false;
  /** Units of the line breaks, `\n` and the `\r` of a `\r\n`. */
  breakUnits = 0;
  lineBreaks = 0;
  hasShortLine = false;
  /** Characters of the line that trimming keeps, at least. */
  private lineKept = 0;

  ascii(code: number, text: string, index: number): void {
    if (isLineBreakAt(code, text, index)) {
      this.breakUnits += 1;
      if (code === LINE_FEED) this.endLine();
      return;
    }
    const cost = ASCII_COSTS[code];
    if (cost === undefined) return;
    this.add(code, 1, [cost.component, cost.path]);
    this.isPathRewritten ||= cost.isPathRewritten;
    this.isPathDifferent ||= cost.isPathDifferent;
    this.hasPercent ||= code === PERCENT;
  }

  /** `units` code units of one code point, `escapes` characters each when encoded. */
  other(units: number, escapes: number, codePoint: number): void {
    const canonical = canonicalLengthOfCodePoint(codePoint);
    this.add(codePoint, canonical, [escapes * units, escapes * units]);
  }

  /** A lone surrogate has no percent form, and its path form is U+FFFD. */
  loneSurrogate(unit: number): void {
    this.other(1, THREE_BYTE_ESCAPES, unit);
    this.isPathDifferent = true;
  }

  endLine(): void {
    this.hasShortLine ||= this.lineKept < MIN_REDACTED_LENGTH;
    this.lineKept = 0;
    this.lineBreaks += 1;
  }

  /** The last line has no break after it. */
  finish(): void {
    this.hasShortLine ||= this.lineKept < MIN_REDACTED_LENGTH;
  }

  private add(
    codePoint: number,
    canonical: number,
    [component, path]: readonly [number, number],
  ): void {
    const units = codePoint >= BASIC_PLANE ? 2 : 1;
    this.length += units;
    this.canonical += canonical;
    this.component += component;
    this.path += path;
    if (!WHITESPACE.has(codePoint)) this.lineKept += units;
  }
}

/** Adds the code unit at `index`; returns how many units it took. */
function tallyAt(tally: ValueTally, text: string, index: number): number {
  const unit = text.charCodeAt(index);
  if (unit < ASCII_LIMIT) {
    tally.ascii(unit, text, index);
    return 1;
  }
  if (isHighSurrogate(unit) && isLowSurrogate(text.charCodeAt(index + 1))) {
    tally.other(2, PAIR_UNIT_ESCAPES, text.codePointAt(index) ?? unit);
    return 2;
  }
  if (isHighSurrogate(unit) || isLowSurrogate(unit)) tally.loneSurrogate(unit);
  else {
    const escapes =
      unit < TWO_BYTE_LIMIT ? TWO_BYTE_ESCAPES : THREE_BYTE_ESCAPES;
    tally.other(1, escapes, unit);
  }
  return 1;
}

/** `null` when the value alone is longer than `room`: no tally is needed then. */
function tallyOf(value: string, room: number): ValueTally | null {
  if (value.length > room) return null;
  const tally = new ValueTally();
  for (let index = 0; index < value.length;) {
    index += tallyAt(tally, value, index);
  }
  tally.finish();
  return tally;
}

/**
 * One form costs its canonical text, its percent-encoded form unless that is
 * the text itself (every character unreserved), and its path form unless that
 * is the text or the percent-encoded form.
 */
function formCost(totals: FormTotals): number {
  const isComponentSame = totals.component === totals.length;
  const isPathSame = totals.path === totals.length && !totals.isPathRewritten;
  const isPathCounted = !isPathSame && totals.isPathDifferent;
  return (
    totals.canonical +
    (isComponentSame ? 0 : totals.component) +
    (isPathCounted ? totals.path : 0)
  );
}

/**
 * The whole value as one text: its line breaks are percent-encoded, and a
 * path form drops them, so that form differs from the others.
 */
function wholeCost(tally: ValueTally): number {
  return formCost({
    length: tally.length + tally.breakUnits,
    canonical: tally.canonical + tally.breakUnits,
    component: tally.component + ESCAPE * tally.breakUnits,
    path: tally.path,
    isPathRewritten: true,
    isPathDifferent: true,
  });
}

/**
 * The variants of each text (the lines, and the whole value too when a line
 * is too short to be a secret; the lines together cost no more than one text
 * of all of them), each text twice when it is also matched trimmed, plus the
 * whole value indexed for URL pieces.
 */
function boundOf(tally: ValueTally, copies: number): number {
  const hasWhole = tally.lineBreaks > 0 && tally.hasShortLine;
  const textCount = copies * (tally.lineBreaks + 1 + Number(hasWhole));
  const variants =
    copies * (formCost(tally) + (hasWhole ? wholeCost(tally) : 0));
  const gramFactor = tally.hasPercent ? DECODED_GRAM_FACTOR : 1;
  const grams = gramFactor * (tally.canonical + tally.breakUnits);
  return variants + grams + TEXT_WORK * textCount;
}

/**
 * At least the canonical units `prepareValues` makes of the distinct
 * `values`; once it passes `limit` it stops reading and returns a number over
 * it, so a huge value costs no more than the limit to turn down.
 */
export function variantWorkBound(
  values: readonly string[],
  limit: number,
): number {
  let total = 0;
  for (const value of new Set(values)) {
    const tally = tallyOf(value, limit - total);
    const copies = EDGE_SPACE.test(value) ? 2 : 1;
    total += tally === null ? limit - total + 1 : boundOf(tally, copies);
    if (total > limit) return total;
  }
  return total;
}

/** The most characters a URL parser writes `text` as, percent escapes included. */
function escapedLengthOf(text: string): number {
  let length = 0;
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    if (unit < ASCII_LIMIT) length += ASCII_COSTS[unit]?.path ?? ESCAPE;
    else if (isHighSurrogate(unit) || isLowSurrogate(unit)) {
      length += PAIR_UNIT_ESCAPES;
    } else {
      length += unit < TWO_BYTE_LIMIT ? TWO_BYTE_ESCAPES : THREE_BYTE_ESCAPES;
    }
  }
  return length;
}

function urlCount(text: string): number {
  let urls = 0;
  for (
    let index = text.indexOf(SCHEME_SEPARATOR);
    index !== -1;
    index = text.indexOf(SCHEME_SEPARATOR, index + 1)
  ) {
    urls += 1;
  }
  return urls;
}

/**
 * The work of cleaning one free-text field: its canonical form, read twice,
 * and, when it holds a URL, everything a URL in it can be written out as.
 */
export function textWork(text: string): number {
  const urls = urlCount(text);
  const written = urls === 0 ? 0 : READS * escapedLengthOf(text);
  return READS * canonicalLengthOf(text) + written + URL_WORK * urls;
}

/** The work of cleaning one URL field; one past the cap is never read. */
export function urlWork(url: string): number {
  if (url.length > MAX_URL_LENGTH) return URL_WORK;
  const read = READS * (canonicalLengthOf(url) + escapedLengthOf(url));
  return read + URL_WORK;
}
