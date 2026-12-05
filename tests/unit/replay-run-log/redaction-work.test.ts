import { describe, expect, it } from 'vitest';

import { prepareValues } from '../../../src/replay-run-log/domain/redact-values.ts';
import {
  TEXT_WORK,
  URL_WORK,
  textWork,
  variantWorkBound,
} from '../../../src/replay-run-log/domain/redaction-work.ts';

const RUNS = 4000;
const SEED = 20_261_207;
const NO_LIMIT = Number.MAX_SAFE_INTEGER;
const PIECES = [
  'a',
  'Z',
  '7',
  ' ',
  ',',
  '-',
  '.',
  '/',
  '\\',
  '%',
  '%2e',
  '?',
  '#',
  '@',
  ':',
  '://',
  'https://',
  'about://h/',
  '[',
  '"',
  '\t',
  '\n',
  '\r\n',
  'é',
  'ß',
  '中',
  'İ',
  '\u{1f600}',
  '\ud800',
  '\udc00',
  '㍿',
  'ﬃ',
  'xn--',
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

function valueOf(random: Random): string {
  const count = 1 + Math.floor(random() * 24);
  return Array.from(
    { length: count },
    () => PIECES[Math.floor(random() * PIECES.length)] ?? '',
  ).join('');
}

function csv(lines: number): string {
  return Array.from(
    { length: lines },
    (_, index) => `2026-12-05,order-${index},EUR,${(index * 37) % 1000}`,
  ).join('\n');
}

describe('src/replay-run-log/domain/redaction-work.ts', () => {
  it(`is never below the length of the variants of ${RUNS} values`, () => {
    const random = randomFrom(SEED);
    const under = Array.from({ length: RUNS }, () => valueOf(random)).filter(
      (value) =>
        variantWorkBound([value], NO_LIMIT) < prepareValues([value]).length,
    );
    expect(under.slice(0, 3)).toStrictEqual([]);
  });

  it('is the length of the variants and the indexed runs plus a fixed work for each text', () => {
    // 14 for the value, 14 for its runs, 48 for the text.
    expect(variantWorkBound(['hunter2-Secret'], NO_LIMIT)).toBe(76);
    expect(TEXT_WORK).toBe(48);
    expect(variantWorkBound(['C++ tutorial'], NO_LIMIT)).toBe(
      prepareValues(['C++ tutorial']).length + TEXT_WORK,
    );
  });

  it('counts each line of a multi-line value as a text of its own', () => {
    // The lines, the whole value with its breaks indexed, a fixed work per line.
    expect(variantWorkBound(['abcd\nefgh'], NO_LIMIT)).toBe(8 + 9 + 96);
    expect(variantWorkBound(['abcd\r\nefgh\nijkl'], NO_LIMIT)).toBe(
      12 + 15 + 144,
    );
  });

  it('counts free text by its length and a fixed work for each URL in it', () => {
    expect(textWork('see http://a.b/ and http://c.d/x')).toBe(
      32 + 2 * URL_WORK,
    );
    expect(textWork('no address here')).toBe(15);
  });

  it('stays within a few percent of the variants of a pasted file', () => {
    const lines = 24_000;
    const paste = csv(lines);
    const exact = prepareValues([paste]).length + TEXT_WORK * lines;
    expect(variantWorkBound([paste], NO_LIMIT)).toBeLessThan(exact * 1.05);
  });

  it('counts a value filled many times once', () => {
    const value = 'x'.repeat(1000);
    expect(variantWorkBound([value, value, value], NO_LIMIT)).toBe(
      1000 + 1000 + 48,
    );
  });

  it('stops counting once the limit is passed', () => {
    const huge = 'a'.repeat(50_000_000);
    const start = performance.now();
    expect(variantWorkBound([huge], 1000)).toBeGreaterThan(1000);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
