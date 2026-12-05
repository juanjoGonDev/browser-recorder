import { describe, expect, it } from 'vitest';

import {
  findSchemeStart,
  findUrlSpans,
} from '../../../src/replay-run-log/domain/url-spans.ts';

function spansOf(text: string): string[] {
  return findUrlSpans(text).map(({ start, end }) => text.slice(start, end));
}

describe('src/replay-run-log/domain/url-spans.ts', () => {
  it('takes a URL whole up to whitespace, < or >, and a double quote inside it', () => {
    expect(
      spansOf('at https://xn---"v,ww-h2e.shop.test/p?q=1 end'),
    ).toStrictEqual(['https://xn---"v,ww-h2e.shop.test/p?q=1']);
    expect(spansOf('to "https://a"b.test/?q=1", waiting')).toStrictEqual([
      'https://a"b.test/?q=1',
    ]);
    expect(spansOf("see https://s.test/a'b`c?d=1#e now")).toStrictEqual([
      "https://s.test/a'b`c?d=1#e",
    ]);
    expect(spansOf('"https://s.test/x" <ftp://h.test/y>')).toStrictEqual([
      'https://s.test/x',
      'ftp://h.test/y',
    ]);
  });

  it('leaves the punctuation that wraps a URL outside of it', () => {
    expect(spansOf("'https://s.test/x?y=1'")).toStrictEqual([
      'https://s.test/x?y=1',
    ]);
    expect(spansOf('(see https://s.test/x), then')).toStrictEqual([
      'https://s.test/x',
    ]);
    expect(spansOf('https://s.test/a_(b).')).toStrictEqual([
      'https://s.test/a_(b)',
    ]);
    expect(spansOf('https://s.test/x?q=1))')).toStrictEqual([
      'https://s.test/x?q=1',
    ]);
  });

  it('starts a URL at the first letter of its scheme and ignores a bare separator', () => {
    expect(spansOf('1-a+b.c://h/x')).toStrictEqual(['a+b.c://h/x']);
    expect(spansOf('nothing 123:// here and :// there a://')).toStrictEqual([]);
  });

  it('finds the URLs that follow each other and keeps a nested one in its span', () => {
    expect(spansOf('a://b c://d')).toStrictEqual(['a://b', 'c://d']);
    expect(spansOf('https://a.test/r/https://u:p@b.test/x')).toStrictEqual([
      'https://a.test/r/https://u:p@b.test/x',
    ]);
  });

  it('reads a long text without a URL in linear time', () => {
    const text = `${'a'.repeat(300_000)} ${'-'.repeat(300_000)}://`;
    const start = performance.now();
    expect(findUrlSpans(text)).toStrictEqual([]);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('finds a scheme start from a position, never before it', () => {
    expect(findSchemeStart('xhttps://a', 1)).toBe(1);
    expect(findSchemeStart('xhttps://a', 2)).toBe(2);
    expect(findSchemeStart('no scheme', 0)).toBe(-1);
  });
});
