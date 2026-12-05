import { domainToUnicode } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  decodeLabel,
  percentDecode,
} from '../../../src/replay-run-log/domain/decode-url-piece.ts';

const RUNS = 3000;
const SEED = 20_261_208;
const LABEL_PIECES = [
  'a',
  'z',
  '0',
  '9',
  '-',
  'é',
  'ü',
  'ß',
  '中',
  '文',
  'Ж',
  'Ω',
  '\u{1d4b3}',
  'İ',
  'K',
  'Q',
];

type Random = () => number;

/** mulberry32: a fixed seed makes a failure reproducible. */
function randomFrom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** The labels a URL parser writes for a random host, punycode included. */
function parsedLabelsOf(random: Random): string[] {
  const length = 1 + Math.floor(random() * 12);
  const label = Array.from(
    { length },
    () => LABEL_PIECES[Math.floor(random() * LABEL_PIECES.length)] ?? 'a',
  ).join('');
  try {
    return new URL(`https://${label}.test/`).hostname.split('.');
  } catch {
    return [];
  }
}

describe('src/replay-run-log/domain/decode-url-piece.ts', () => {
  it('decodes a punycode label to the Unicode a browser shows', () => {
    expect(decodeLabel('xn--caf-secret-d7a')).toBe('café-secret');
    expect(decodeLabel('xn--fiq228c')).toBe('中文');
    expect(decodeLabel('XN--bcher-kva')).toBe('bücher');
  });

  it('keeps a label that is not punycode or does not decode', () => {
    expect(decodeLabel('shop')).toBe('shop');
    expect(decodeLabel('xn--')).toBe('xn--');
    expect(decodeLabel('xn--aé')).toBe('xn--aé');
    expect(decodeLabel('xn--99999999999')).toBe('xn--99999999999');
  });

  it(`decodes ${RUNS} parsed labels as url.domainToUnicode does`, () => {
    const random = randomFrom(SEED);
    const labels = Array.from({ length: RUNS }, () => parsedLabelsOf(random))
      .flat()
      .filter((label) => label.startsWith('xn--'));
    const differing = labels.filter(
      (label) => decodeLabel(label) !== domainToUnicode(label),
    );
    expect(labels.length).toBeGreaterThan(RUNS / 2);
    expect(differing.slice(0, 3)).toStrictEqual([]);
  });

  it('decodes percent escapes as UTF-8 and keeps what does not decode', () => {
    expect(percentDecode('my%20QVZJ%20secret')).toBe('my QVZJ secret');
    expect(percentDecode('%E4%B8%AD%E6%96%87')).toBe('中文');
    expect(percentDecode('a%2Fb%2fc')).toBe('a/b/c');
    expect(percentDecode('100%')).toBe('100%');
    expect(percentDecode('%zz%4')).toBe('%zz%4');
    expect(percentDecode('x%E4%B8y')).toBe('x�y');
    expect(percentDecode('plain')).toBe('plain');
  });
});
