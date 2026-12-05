import { HOST_FORM_UNIT_COST, MAX_HOST_FORM_UNITS } from './value-forms.ts';
import { MIN_REDACTED_LENGTH } from './value-variants.ts';

/*
 * An upper bound of the characters `variantsOf` makes of a value, read from the
 * value in one pass and without building a variant, so a run too large to
 * redact in time is found before any of that work is done.
 */

const ASCII_LIMIT = 0x80;
const TWO_BYTE_LIMIT = 0x800;
const LINE_FEED = 0x0a;
const CARRIAGE_RETURN = 0x0d;
const AT_SIGN = 0x40;
const SLASH = 0x2f;
/** Characters of `%XX` per UTF-8 byte. */
const ESCAPE = 3;
const TWO_BYTE_ESCAPES = 2 * ESCAPE;
const THREE_BYTE_ESCAPES = 3 * ESCAPE;
/** A surrogate pair is four bytes, two of them per code unit. */
const PAIR_UNIT_ESCAPES = 2 * ESCAPE;
/**
 * A text with a URL adds each URL inside it and two reduced forms of each,
 * and two reduced forms of the whole text; a reduced form costs at most twice
 * what it reduces.
 */
const URL_FORMS = 9;
/** The two reduced forms of a multi-line value read as one URL. */
const WHOLE_URL_FORMS = 4;
/**
 * What one text costs beyond its characters: its variants are built, folded
 * and added to the matcher one by one, which a short text pays many times
 * over its length.
 */
export const TEXT_WORK = 48;
/** What one URL costs beyond its characters: it is parsed and reduced. */
export const URL_WORK = 64;
const SCHEME_SEPARATOR = '://';

const UNRESERVED = /[A-Za-z0-9\-_.!~*'()]/u;
const PATH_ESCAPED = /[\u0000-\u0008\u000b\u000c\u000e-\u001f "#<>?`{}\u007f]/u;
const PATH_REWRITTEN = /[/\\\t\n\r]/u;
const PATH_DIFFERS_FROM_COMPONENT = /[\t\n\r$%&+,/:;=@[\\\]^|]/u;
const CUT = /[?#]/u;

/** What one ASCII character adds: its percent-encoded and path-encoded lengths. */
interface AsciiCost {
  readonly component: number;
  readonly path: number;
  readonly isPathRewritten: boolean;
  readonly isPathDifferent: boolean;
  readonly isCut: boolean;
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
      isCut: CUT.test(character),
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

/** The last slash of a `://`. */
function isSchemeEnd(code: number, text: string, index: number): boolean {
  return code === SLASH && text.startsWith(SCHEME_SEPARATOR, index - 2);
}

/** What a form of the value is made of, line breaks left out. */
interface FormTotals {
  readonly length: number;
  readonly component: number;
  readonly path: number;
  readonly isPathRewritten: boolean;
  readonly isPathDifferent: boolean;
}

/** The totals of one value that the bound is made of. */
class ValueTally implements FormTotals {
  length = 0;
  component = 0;
  path = 0;
  isPathRewritten = false;
  isPathDifferent = false;
  hasCut = false;
  hasCredentials = false;
  hasUrl = false;
  isAscii = true;
  /** Units of the line breaks, `\n` and the `\r` of a `\r\n`. */
  breakUnits = 0;
  lineBreaks = 0;
  hasShortLine = false;
  private lineLength = 0;

  ascii(code: number, text: string, index: number): void {
    if (isLineBreakAt(code, text, index)) {
      this.breakUnits += 1;
      if (code === LINE_FEED) this.endLine();
      return;
    }
    const cost = ASCII_COSTS[code];
    if (cost === undefined) return;
    this.add(1, cost.component, cost.path);
    this.isPathRewritten ||= cost.isPathRewritten;
    this.isPathDifferent ||= cost.isPathDifferent;
    this.hasCut ||= cost.isCut;
    this.hasCredentials ||= code === AT_SIGN;
    this.hasUrl ||= isSchemeEnd(code, text, index);
  }

  /** `units` code units that percent-encode to `escapes` characters each. */
  other(units: number, escapes: number): void {
    this.add(units, escapes * units, escapes * units);
    this.isAscii = false;
  }

  /** A lone surrogate has no percent form, and its path form is U+FFFD. */
  loneSurrogate(): void {
    this.other(1, THREE_BYTE_ESCAPES);
    this.isPathDifferent = true;
  }

  endLine(): void {
    this.hasShortLine ||= this.lineLength < MIN_REDACTED_LENGTH;
    this.lineLength = 0;
    this.lineBreaks += 1;
  }

  /** The last line has no break after it. */
  finish(): void {
    this.hasShortLine ||= this.lineLength < MIN_REDACTED_LENGTH;
  }

  private add(units: number, component: number, path: number): void {
    this.length += units;
    this.component += component;
    this.path += path;
    this.lineLength += units;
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
    tally.other(2, PAIR_UNIT_ESCAPES);
    return 2;
  }
  if (isHighSurrogate(unit) || isLowSurrogate(unit)) tally.loneSurrogate();
  else {
    tally.other(
      1,
      unit < TWO_BYTE_LIMIT ? TWO_BYTE_ESCAPES : THREE_BYTE_ESCAPES,
    );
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
 * One form costs its text, its percent-encoded form unless that is the text
 * itself (every character unreserved), and its path form unless that is the
 * text or the percent-encoded form.
 */
function formCost(totals: FormTotals): number {
  const isComponentSame = totals.component === totals.length;
  const isPathSame = totals.path === totals.length && !totals.isPathRewritten;
  const isPathCounted = !isPathSame && totals.isPathDifferent;
  return (
    totals.length +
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
    component: tally.component + ESCAPE * tally.breakUnits,
    path: tally.path,
    isPathRewritten: true,
    isPathDifferent: true,
  });
}

/**
 * Each text (the lines, and the whole value too when a line is too short to
 * be a secret) has at most `forms` forms, each no costlier than the text; the
 * lines together cost no more than one text of all of them.
 */
function boundOf(tally: ValueTally): number {
  const forms =
    1 +
    Number(tally.hasCut) +
    Number(tally.hasCredentials) +
    URL_FORMS * Number(tally.hasUrl);
  const hasWhole = tally.lineBreaks > 0 && tally.hasShortLine;
  const textCount = tally.lineBreaks + 1 + Number(hasWhole);
  const texts =
    formCost(tally) + (hasWhole ? wholeCost(tally) : 0) + TEXT_WORK * textCount;
  const hasHostForm =
    !tally.isAscii &&
    tally.lineBreaks === 0 &&
    tally.length <= MAX_HOST_FORM_UNITS;
  const host = hasHostForm ? HOST_FORM_UNIT_COST * tally.length : 0;
  const hasWholeUrl = tally.hasUrl && tally.lineBreaks > 0;
  const wholeUrl = hasWholeUrl
    ? WHOLE_URL_FORMS * (wholeCost(tally) + TEXT_WORK)
    : 0;
  return forms * texts + wholeUrl + host;
}

/**
 * At least the characters of every variant of the distinct `values`; once it
 * passes `limit` it stops reading and returns a number over it, so a huge
 * value costs no more than the limit to turn down.
 */
export function variantWorkBound(
  values: readonly string[],
  limit: number,
): number {
  let total = 0;
  for (const value of new Set(values)) {
    const tally = tallyOf(value, limit - total);
    total += tally === null ? limit - total + 1 : boundOf(tally);
    if (total > limit) return total;
  }
  return total;
}

/** The work of cleaning one free-text field: its characters and its URLs. */
export function textWork(text: string): number {
  let urls = 0;
  for (
    let index = text.indexOf(SCHEME_SEPARATOR);
    index !== -1;
    index = text.indexOf(SCHEME_SEPARATOR, index + 1)
  ) {
    urls += 1;
  }
  return text.length + URL_WORK * urls;
}
