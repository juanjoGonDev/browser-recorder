import { describe, expect, it } from 'vitest';

import { variantsOf } from '../../../src/replay-run-log/domain/value-variants.ts';

describe('src/replay-run-log/domain/value-variants.ts', () => {
  it('holds the value and nothing shorter than four characters', () => {
    expect(variantsOf('hunter2')).toStrictEqual(['hunter2']);
    expect(variantsOf('abc')).toStrictEqual([]);
  });

  it('adds the percent-encoded and the browser path-encoded forms', () => {
    expect(variantsOf('C++ tutorial')).toStrictEqual([
      'C++ tutorial',
      'C%2B%2B%20tutorial',
      'C++%20tutorial',
    ]);
  });

  it('holds each line of a multi-line value instead of the whole value', () => {
    expect(variantsOf('first-secret\r\nsecond-secret')).toStrictEqual([
      'first-secret',
      'second-secret',
    ]);
  });

  it('keeps the whole value when a line is too short to be a secret itself', () => {
    expect(variantsOf('ab\ncdef')).toContain('ab\ncdef');
  });

  it('adds the reduced form of a web URL, without the slash a parser adds', () => {
    expect(variantsOf('https://u:p@hooks.test:443/a/b?x=1#f')).toContain(
      'https://hooks.test/a/b',
    );
    expect(variantsOf('https://site.test?x=1')).toContain('https://site.test');
    expect(variantsOf('mypass://word')).not.toContain('mypass:');
  });

  it('is total on a lone surrogate', () => {
    expect(variantsOf('abc\uD83D')).toContain('abc\uD83D');
  });
});
