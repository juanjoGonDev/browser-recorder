/*
 * The text a browser shows for a piece of a URL as it is written out: a
 * punycode host label as Unicode, percent escapes as the characters they
 * stand for. A piece is checked in both forms, so an encoding cannot hide a
 * typed value.
 */

const PUNYCODE_PREFIX = 'xn--';
const BASE = 36;
const T_MIN = 1;
const T_MAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_CODE_POINT = 0x80;
const MAX_CODE_POINT = 0x10ffff;
const DIGIT_ZERO = 0x30;
const LETTER_A = 0x61;
const LETTERS = 26;
const ASCII_LIMIT = 0x80;
const ESCAPE_RUN = /(?:%[0-9A-Fa-f]{2})+/gu;
const ESCAPE_LENGTH = 3;
const HEX = 16;
/** Not fatal: a byte that is no UTF-8 reads as U+FFFD. */
const UTF8 = new TextDecoder();

class InvalidPunycode extends Error {}

/** The value of a punycode digit: `a`-`z` are 0-25, `0`-`9` are 26-35. */
function digitOf(text: string, index: number): number {
  if (index >= text.length) throw new InvalidPunycode();
  const code = text.toLowerCase().charCodeAt(index);
  if (code >= LETTER_A && code < LETTER_A + LETTERS) return code - LETTER_A;
  const digit = code - DIGIT_ZERO;
  if (digit >= 0 && digit < BASE - LETTERS) return digit + LETTERS;
  throw new InvalidPunycode();
}

function thresholdOf(k: number, bias: number): number {
  if (k <= bias) return T_MIN;
  return k >= bias + T_MAX ? T_MAX : k - bias;
}

/** RFC 3492, section 6.1. */
function adapt(delta: number, points: number, isFirst: boolean): number {
  let scaled = isFirst ? Math.floor(delta / DAMP) : Math.floor(delta / 2);
  scaled += Math.floor(scaled / points);
  let k = 0;
  while (scaled > ((BASE - T_MIN) * T_MAX) / 2) {
    scaled = Math.floor(scaled / (BASE - T_MIN));
    k += BASE;
  }
  return k + Math.floor(((BASE - T_MIN + 1) * scaled) / (scaled + SKEW));
}

interface Delta {
  readonly value: number;
  readonly next: number;
}

/** One generalized variable-length integer, starting at `start`. */
function readDelta(text: string, start: number, bias: number): Delta {
  let value = 0;
  let weight = 1;
  let index = start;
  for (let k = BASE; ; k += BASE) {
    const digit = digitOf(text, index);
    index += 1;
    value += digit * weight;
    const threshold = thresholdOf(k, bias);
    if (digit < threshold) return { value, next: index };
    weight *= BASE - threshold;
    if (value > MAX_CODE_POINT * (text.length + 1)) throw new InvalidPunycode();
  }
}

/** RFC 3492, section 6.2. */
function decodePunycode(encoded: string): string {
  const basicEnd = Math.max(encoded.lastIndexOf('-'), 0);
  const output = Array.from(encoded.slice(0, basicEnd), (character) => {
    const code = character.charCodeAt(0);
    if (code >= ASCII_LIMIT) throw new InvalidPunycode();
    return code;
  });
  let codePoint = INITIAL_CODE_POINT;
  let bias = INITIAL_BIAS;
  let position = 0;
  for (let index = basicEnd > 0 ? basicEnd + 1 : 0; index < encoded.length;) {
    const delta = readDelta(encoded, index, bias);
    index = delta.next;
    const total = position + delta.value;
    const points = output.length + 1;
    bias = adapt(delta.value, points, position === 0);
    codePoint += Math.floor(total / points);
    if (codePoint > MAX_CODE_POINT) throw new InvalidPunycode();
    position = total % points;
    output.splice(position, 0, codePoint);
    position += 1;
  }
  return String.fromCodePoint(...output);
}

/** A punycode label (`xn--…`) as Unicode; any other label as it is. */
export function decodeLabel(label: string): string {
  const encoded = label.slice(PUNYCODE_PREFIX.length);
  if (!label.toLowerCase().startsWith(PUNYCODE_PREFIX) || encoded === '') {
    return label;
  }
  try {
    return decodePunycode(encoded);
  } catch {
    return label;
  }
}

function decodeRun(run: string): string {
  try {
    return decodeURIComponent(run);
  } catch {
    const bytes = Uint8Array.from(
      { length: run.length / ESCAPE_LENGTH },
      (_, index) =>
        Number.parseInt(
          run.slice(index * ESCAPE_LENGTH + 1, (index + 1) * ESCAPE_LENGTH),
          HEX,
        ),
    );
    return UTF8.decode(bytes);
  }
}

/** Percent escapes read as UTF-8; anything else as it is. */
export function percentDecode(text: string): string {
  return text.includes('%') ? text.replaceAll(ESCAPE_RUN, decodeRun) : text;
}
