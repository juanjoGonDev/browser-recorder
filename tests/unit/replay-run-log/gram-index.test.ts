import { describe, expect, it } from 'vitest';

import { createGramIndex } from '../../../src/replay-run-log/domain/gram-index.ts';

function unitsOf(text: string): Uint16Array {
  return Uint16Array.from(text, (character) => character.charCodeAt(0));
}

/** The positions of `text` where a 4-character window is an indexed run. */
function hitsIn(indexed: readonly string[], text: string): number[] {
  const index = createGramIndex(indexed.map(unitsOf));
  const units = unitsOf(text);
  return Array.from(units.keys()).filter((at) => index.has(units, at));
}

describe('src/replay-run-log/domain/gram-index.ts', () => {
  it('finds every window of four that an indexed text holds', () => {
    expect(hitsIn(['abcdef'], 'xxbcdexx')).toStrictEqual([2]);
    expect(hitsIn(['abcdef'], 'abcdef')).toStrictEqual([0, 1, 2]);
    expect(hitsIn(['abcdef', 'wxyz'], 'cdef-wxyz')).toStrictEqual([0, 5]);
  });

  it('finds nothing for a run of three or a window past the end', () => {
    expect(hitsIn(['abcdef'], 'abc-def')).toStrictEqual([]);
    expect(hitsIn(['abc'], 'abc')).toStrictEqual([]);
    expect(hitsIn(['abcd'], 'xabc')).toStrictEqual([]);
  });

  it('tells apart windows that share a prefix or a suffix', () => {
    expect(hitsIn(['aaab'], 'aaaa aaac baaa')).toStrictEqual([]);
    expect(hitsIn(['aaab', 'aaaa'], 'aaaa aaab')).toStrictEqual([0, 5]);
  });

  it('indexes any code unit, the zero unit and the highest one included', () => {
    expect(
      hitsIn(['\u0000\u0000\u0000\u0000'], 'a\u0000\u0000\u0000\u0000'),
    ).toStrictEqual([1]);
    expect(hitsIn(['￿中\u0000x'], '￿中\u0000x')).toStrictEqual([0]);
    expect(hitsIn([], 'abcd')).toStrictEqual([]);
  });

  it('builds from a long text and many copies of it in linear time', () => {
    const long = unitsOf(
      Array.from({ length: 200_000 }, (_, index) => String(index)).join(','),
    );
    const start = performance.now();
    const index = createGramIndex([long, long, long]);
    expect(index.has(long, long.length - 4)).toBe(true);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('finds a short text only as a whole window of three', () => {
    const index = createGramIndex([], [unitsOf('abc')]);
    const units = unitsOf('xabcx-ab');
    const hits = Array.from(units.keys()).filter((at) =>
      index.hasShort(units, at),
    );
    expect(hits).toStrictEqual([1]);
    expect(index.has(units, 1)).toBe(false);
  });
});
