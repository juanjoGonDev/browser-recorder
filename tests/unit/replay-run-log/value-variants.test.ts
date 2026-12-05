import { describe, expect, it } from 'vitest';

import {
  encodePath,
  variantsOf,
} from '../../../src/replay-run-log/domain/value-variants.ts';

/** Every ASCII character, and some that a path writes in other ways. */
const PATH_CHARACTERS = [
  ...Array.from({ length: 0x80 }, (_, code) => String.fromCharCode(code)),
  'é',
  '中',
  '\u{1f600}',
  '\ud800',
  '\udc00',
];

const ASCII_PAIRS = PATH_CHARACTERS.slice(0, 0x80).flatMap((first) =>
  PATH_CHARACTERS.slice(0, 0x80).map((second) => first + second),
);

/** A lone surrogate has no percent form: the run log gives it none. */
function componentOf(text: string): string {
  try {
    return encodeURIComponent(text);
  } catch {
    return '';
  }
}

/** What a browser writes as the path, through the parser itself. */
function parsedPath(text: string): string {
  const url = new URL('http://host/');
  url.pathname = text;
  return url.pathname.slice(1);
}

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

  it('adds the part a reduction keeps before a query or a fragment', () => {
    expect(variantsOf('MyPass#2024')).toContain('MyPass');
    expect(variantsOf('XXXXSECRETXXXX?x=1')).toContain('XXXXSECRETXXXX');
    expect(variantsOf('learn C# fast')).toStrictEqual(
      expect.arrayContaining(['learn C', 'learn%20C']),
    );
  });

  it('adds the part a reduction keeps after the credentials', () => {
    expect(variantsOf('admin:Sup3rPw@intranet')).toContain('intranet');
    expect(variantsOf('p@ss@host.test/a?q=1')).toContain('host.test/a');
  });

  it('adds every URL inside a value and its reduced forms', () => {
    const value =
      'Hook: https://u:p@site.test/QVX/https://v:w@b.test/z?q=1 end';
    expect(variantsOf(value)).toStrictEqual(
      expect.arrayContaining([
        'https://u:p@site.test/QVX/https://v:w@b.test/z?q=1',
        'https://site.test/QVX/https://v:w@b.test/z',
        'https://site.test/QVX/https://b.test/z',
      ]),
    );
  });

  it('adds nothing for a value without a cut, credentials or URL', () => {
    expect(variantsOf('plain-Value')).toStrictEqual(['plain-Value']);
  });

  it('adds the IDNA form of a short non-ASCII value, as a browser writes a host', () => {
    expect(variantsOf('Café-Secret')).toContain('xn--caf-secret-d7a');
    expect(variantsOf('bücher.test')).toContain('xn--bcher-kva.test');
    expect(variantsOf(`ü${'a'.repeat(300)}`)).not.toContain(
      expect.stringMatching(/^xn--/u),
    );
  });

  it('writes the path form of every character as the URL parser does', () => {
    const texts = [...PATH_CHARACTERS, ...ASCII_PAIRS].map(
      (piece) => `ab${piece}cd`,
    );
    const differing = texts.filter(
      (text) => encodePath(text, componentOf(text)) !== parsedPath(text),
    );
    expect(differing).toStrictEqual([]);
  });

  it('is total on a lone surrogate', () => {
    expect(variantsOf('abc\uD83D')).toContain('abc\uD83D');
  });
});
