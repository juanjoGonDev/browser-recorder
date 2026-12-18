import { describe, expect, it } from 'vitest';
import { stripPathParameters } from '../../../src/recording-capture/domain/strip-path-parameters.ts';

describe('src/recording-capture/domain/strip-path-parameters.ts', () => {
  it('drops a jsessionid matrix parameter from the path', () => {
    expect(
      stripPathParameters('https://idp.test/sso/login;jsessionid=AB12?x=1#h'),
    ).toBe('https://idp.test/sso/login?x=1#h');
  });

  it('drops the parameters of every path segment', () => {
    expect(
      stripPathParameters('https://idp.test/a;v=1/b;sid=2;lang=es/c'),
    ).toBe('https://idp.test/a/b/c');
  });

  it('leaves a semicolon in the query or the fragment alone', () => {
    const url = 'https://idp.test/a?next=/b;c=1#frag;x';
    expect(stripPathParameters(url)).toBe(url);
  });

  it('returns a URL without path parameters byte for byte', () => {
    expect(stripPathParameters('https://idp.test')).toBe('https://idp.test');
  });

  it('returns an unparseable URL unchanged', () => {
    expect(stripPathParameters('/start;jsessionid=1')).toBe(
      '/start;jsessionid=1',
    );
  });

  it('keeps only the text before the first semicolon, whatever follows it', () => {
    expect(stripPathParameters('https://files.test/files/a;b.txt')).toBe(
      'https://files.test/files/a',
    );
    expect(stripPathParameters('https://app.test/a;x=1/b;y;z')).toBe(
      'https://app.test/a/b',
    );
  });
});
