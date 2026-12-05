import { describe, expect, it } from 'vitest';

import { createMultiPatternMatcher } from '../../../src/replay-run-log/domain/multi-pattern-matcher.ts';

function units(text: string): Uint16Array {
  return Uint16Array.from({ length: text.length }, (_, index) =>
    text.charCodeAt(index),
  );
}

function matcherOf(...patterns: string[]) {
  return createMultiPatternMatcher(patterns.map(units));
}

function rangesIn(text: string, ...patterns: string[]): number[][] {
  return matcherOf(...patterns)
    .find(units(text))
    .map(([start, end]) => [start, end]);
}

describe('src/replay-run-log/domain/multi-pattern-matcher.ts', () => {
  it('finds every occurrence of a pattern', () => {
    expect(rangesIn('xx abcd yy abcd', 'abcd')).toStrictEqual([
      [3, 7],
      [11, 15],
    ]);
  });

  it('finds nothing in text without a pattern and nothing without patterns', () => {
    expect(rangesIn('hello world', 'abcd')).toStrictEqual([]);
    expect(rangesIn('hello world')).toStrictEqual([]);
  });

  it('merges overlapping and touching matches into one range', () => {
    expect(rangesIn('abcdefghi', 'abcdef', 'defghi')).toStrictEqual([[0, 9]]);
    expect(rangesIn('abcdefgh', 'abcd', 'efgh')).toStrictEqual([[0, 8]]);
  });

  it('covers the longest of the patterns that end at one position', () => {
    expect(rangesIn('x pass1234567 y', 'pass1234567', '1234567')).toStrictEqual(
      [[2, 13]],
    );
    expect(rangesIn('xx 1234567', 'pass1234567', '1234567')).toStrictEqual([
      [3, 10],
    ]);
  });

  it('follows failure links when a partial match breaks', () => {
    expect(rangesIn('aaaab aaab', 'aaab')).toStrictEqual([
      [1, 5],
      [6, 10],
    ]);
    expect(rangesIn('abcabcabd', 'abcabd')).toStrictEqual([[3, 9]]);
  });

  it('matches a pattern that is a suffix of another one', () => {
    expect(rangesIn('zz bcdef', 'abcdef', 'bcdef')).toStrictEqual([[3, 8]]);
  });

  it('matches duplicated patterns once', () => {
    expect(rangesIn('abcd', 'abcd', 'abcd')).toStrictEqual([[0, 4]]);
  });

  it('matches every unit of the alphabet', () => {
    const pattern = String.fromCharCode(0, 0xffff, 0xd83d, 0xde00);
    expect(rangesIn(`a${pattern}b`, pattern)).toStrictEqual([[1, 5]]);
  });

  it('finds a pattern that ends inside a longer partial match that then breaks', () => {
    expect(
      rangesIn(
        'login failed for xs3cr3t-value-mo!',
        'xs3cr3t-value-more',
        's3cr3t-value',
      ),
    ).toStrictEqual([[18, 30]]);
    expect(rangesIn('abcdx', 'abcdef', 'bcd')).toStrictEqual([[1, 4]]);
  });

  it('finds a pattern reached only through a chain of failure links', () => {
    expect(rangesIn('xabcdz', 'abcdef', 'bcdeg', 'cd')).toStrictEqual([[3, 5]]);
  });

  it.each([48, 49, 4096])(
    'holds a transition for each of %i units when no two patterns share a prefix',
    (total) => {
      const patterns = Array.from({ length: total / 4 }, (_, id) =>
        String.fromCharCode(
          0x4e00 + id * 4,
          0x4e01 + id * 4,
          0x4e02 + id * 4,
          0x4e03 + id * 4,
        ),
      );
      if (total % 4 !== 0) patterns.push('\u0001');
      const text = patterns.join(' ');
      expect(rangesIn(text, ...patterns)).toHaveLength(patterns.length);
    },
  );

  it('matches thousands of patterns that share a prefix and a suffix', () => {
    const patterns = Array.from({ length: 3000 }, (_, id) => `key-${id}-end`);
    const text = patterns.slice(2990).join(' ');
    expect(rangesIn(text, ...patterns)).toHaveLength(10);
  });

  it('builds in linear time for patterns that share a long prefix', () => {
    const prefix = 'p'.repeat(200);
    const patterns = Array.from({ length: 5000 }, (_, id) => `${prefix}${id}`);
    const start = performance.now();
    const found = rangesIn(`x ${prefix}4999 y`, ...patterns);
    expect(found).toStrictEqual([[2, 2 + 200 + 4]]);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
