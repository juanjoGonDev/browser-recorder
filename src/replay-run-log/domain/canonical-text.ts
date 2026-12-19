/*
 * The one form typed values and log text are compared in, on both sides: each
 * character with the combining marks after it is NFKC-normalized, then case
 * folded code point by code point (lower, upper, lower case: `ß`, `ẞ` and `SS`
 * are all `ss`; `ﬀ` is `ff`). The dot above that `İ` folds to is dropped, so
 * `İ`, `I` and `i` are one letter, and a backslash is a slash, as a URL parser
 * reads it. The form may be longer or shorter than the text, so a text that is
 * scanned keeps, for each canonical unit, the range of the original character
 * it comes from.
 */

const ASCII_LIMIT = 0x80;
/** No combining mark lies below this code point. */
const FIRST_MARK = 0x300;
const BASIC_PLANE = 0x10000;
const BACKSLASH = 0x5c;
const SLASH = 0x2f;
const ASCII_UPPER_A = 0x41;
const ASCII_UPPER_Z = 0x5a;
const ASCII_CASE_GAP = 0x20;
const DOT_ABOVE = /\u0307/gu;
const MARK = /^\p{M}$/u;
const UNKNOWN = 0;
const IS_MARK = 1;
const IS_NOT_MARK = 2;
const INITIAL_CAPACITY = 16;

const ASCII_CANONICAL = Uint16Array.from({ length: ASCII_LIMIT }, (_, code) => {
  if (code === BACKSLASH) return SLASH;
  const isUpper = code >= ASCII_UPPER_A && code <= ASCII_UPPER_Z;
  return isUpper ? code + ASCII_CASE_GAP : code;
});

/** Memos: the answers depend on the code point alone. */
const basicMarks = new Uint8Array(BASIC_PLANE);
const astralMarks = new Map<number, boolean>();
const foldedCodePoints = new Map<number, string>();

function isMark(codePoint: number): boolean {
  if (codePoint < FIRST_MARK) return false;
  if (codePoint >= BASIC_PLANE) {
    let isKnownMark = astralMarks.get(codePoint);
    if (isKnownMark === undefined) {
      isKnownMark = MARK.test(String.fromCodePoint(codePoint));
      astralMarks.set(codePoint, isKnownMark);
    }
    return isKnownMark;
  }
  if (basicMarks[codePoint] === UNKNOWN) {
    const isFound = MARK.test(String.fromCharCode(codePoint));
    basicMarks[codePoint] = isFound ? IS_MARK : IS_NOT_MARK;
  }
  return basicMarks[codePoint] === IS_MARK;
}

function fold(text: string): string {
  let folded = '';
  for (const character of text.normalize('NFKC')) {
    folded += character.toLowerCase().toUpperCase().toLowerCase();
  }
  return folded.replaceAll(DOT_ABOVE, '').replaceAll('\\', '/');
}

function foldCodePoint(codePoint: number): string {
  let folded = foldedCodePoints.get(codePoint);
  if (folded === undefined) {
    folded = fold(String.fromCodePoint(codePoint));
    foldedCodePoints.set(codePoint, folded);
  }
  return folded;
}

function unitsOf(codePoint: number): number {
  return codePoint >= BASIC_PLANE ? 2 : 1;
}

/** Where the character at `start`, with the combining marks after it, ends. */
function chunkEnd(text: string, start: number): number {
  let end = start + unitsOf(text.codePointAt(start) ?? 0);
  for (;;) {
    const next = text.codePointAt(end);
    if (next === undefined || !isMark(next)) return end;
    end += unitsOf(next);
  }
}

/** Receives the canonical form of a text, piece by piece. */
interface Sink {
  unit(unit: number, start: number, end: number): void;
  text(folded: string, start: number, end: number): void;
}

function walk(text: string, sink: Sink): void {
  for (let index = 0; index < text.length;) {
    const unit = text.charCodeAt(index);
    const isPlain =
      unit < ASCII_LIMIT && !isMark(text.codePointAt(index + 1) ?? 0);
    if (isPlain) {
      sink.unit(ASCII_CANONICAL[unit] ?? unit, index, index + 1);
      index += 1;
      continue;
    }
    const end = chunkEnd(text, index);
    const codePoint = text.codePointAt(index) ?? 0;
    const isSingle = end - index === unitsOf(codePoint);
    sink.text(
      isSingle ? foldCodePoint(codePoint) : fold(text.slice(index, end)),
      index,
      end,
    );
    index = end;
  }
}

/** Canonical units, and the original range each comes from when asked. */
class UnitBuffer implements Sink {
  units = new Uint16Array(INITIAL_CAPACITY);
  starts = new Int32Array(0);
  ends = new Int32Array(0);
  length = 0;
  private readonly hasOffsets: boolean;

  constructor(hasOffsets: boolean) {
    this.hasOffsets = hasOffsets;
    if (hasOffsets) {
      this.starts = new Int32Array(INITIAL_CAPACITY);
      this.ends = new Int32Array(INITIAL_CAPACITY);
    }
  }

  unit(unit: number, start: number, end: number): void {
    if (this.length === this.units.length) this.grow();
    this.units[this.length] = unit;
    if (this.hasOffsets) {
      this.starts[this.length] = start;
      this.ends[this.length] = end;
    }
    this.length += 1;
  }

  text(folded: string, start: number, end: number): void {
    for (let index = 0; index < folded.length; index += 1) {
      this.unit(folded.charCodeAt(index), start, end);
    }
  }

  private grow(): void {
    const units = new Uint16Array(this.units.length * 2);
    units.set(this.units);
    this.units = units;
    if (!this.hasOffsets) return;
    const starts = new Int32Array(units.length);
    starts.set(this.starts);
    this.starts = starts;
    const ends = new Int32Array(units.length);
    ends.set(this.ends);
    this.ends = ends;
  }
}

/** The canonical form of `text` as UTF-16 code units. */
export function canonicalUnits(text: string): Uint16Array {
  const buffer = new UnitBuffer(false);
  walk(text, buffer);
  return buffer.units.subarray(0, buffer.length);
}

/** A text in canonical form, each unit with the range it comes from. */
export interface CanonicalText {
  readonly units: Uint16Array;
  /** Where the original character of each unit starts. */
  readonly starts: Int32Array;
  /** Where it ends, its combining marks included. */
  readonly ends: Int32Array;
}

export function canonicalText(text: string): CanonicalText {
  const buffer = new UnitBuffer(true);
  walk(text, buffer);
  return {
    units: buffer.units.subarray(0, buffer.length),
    starts: buffer.starts.subarray(0, buffer.length),
    ends: buffer.ends.subarray(0, buffer.length),
  };
}

/** The length of the canonical form of one code point standing alone. */
export function canonicalLengthOfCodePoint(codePoint: number): number {
  return codePoint < ASCII_LIMIT ? 1 : foldCodePoint(codePoint).length;
}

/**
 * At least the length of the canonical form of `text`, read character by
 * character: joining a mark to its letter only ever shortens the form.
 */
export function canonicalLengthOf(text: string): number {
  let length = 0;
  for (let index = 0; index < text.length;) {
    const codePoint = text.codePointAt(index) ?? 0;
    length += canonicalLengthOfCodePoint(codePoint);
    index += unitsOf(codePoint);
  }
  return length;
}
