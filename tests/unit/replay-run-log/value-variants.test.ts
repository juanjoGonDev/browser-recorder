import { describe, expect, it } from 'vitest';

import {
  encodePath,
  gramTextsOf,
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

  it('keeps the whitespace of a value or a line too short without it', () => {
    expect(variantsOf(' J~K')).toStrictEqual([' J~K', '%20J~K']);
    expect(variantsOf('long-line\n ab ')).toStrictEqual([
      'long-line\n ab ',
      'long-line%0A%20ab%20',
      'long-line%20ab%20',
      'long-line\n ab',
      'long-line%0A%20ab',
      'long-line%20ab',
      'long-line',
      ' ab ',
      '%20ab%20',
    ]);
  });

  it('keeps the whole value when a line is too short to be a secret itself', () => {
    expect(variantsOf('ab\ncdef')).toContain('ab\ncdef');
  });

  it('adds no form of a URL, which the run log reads piece by piece', () => {
    expect(variantsOf('MyPass#2024')).toStrictEqual([
      'MyPass#2024',
      'MyPass%232024',
    ]);
    expect(variantsOf('admin:Sup3rPw@intranet')).not.toContain('intranet');
  });

  it('adds each value and line without the whitespace around it', () => {
    expect(variantsOf('  hunter2 \t')).toStrictEqual([
      '  hunter2 \t',
      '%20%20hunter2%20%09',
      '%20%20hunter2%20',
      'hunter2',
    ]);
    expect(variantsOf(' first-secret \n\tsecond-secret ')).toStrictEqual([
      ' first-secret ',
      '%20first-secret%20',
      'first-secret',
      '\tsecond-secret ',
      '%09second-secret%20',
      'second-secret%20',
      'second-secret',
    ]);
  });

  it('indexes the value as typed and the text its percent escapes stand for', () => {
    expect(gramTextsOf(' nW22eemW3W ')).toStrictEqual([' nW22eemW3W ']);
    expect(gramTextsOf('%51VZJ.test')).toStrictEqual([
      '%51VZJ.test',
      'QVZJ.test',
    ]);
    expect(gramTextsOf(' abc ')).toStrictEqual([' abc ']);
    expect(gramTextsOf('abc')).toStrictEqual([]);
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
