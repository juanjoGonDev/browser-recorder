import { describe, expect, it } from 'vitest';
import {
  isFetchableIssuerUrl,
  redirectTarget,
} from '../../../../src/server-trust/domain/issuer-url.ts';

describe('src/server-trust/domain/issuer-url.ts isFetchableIssuerUrl', () => {
  it.each(['http://ca.test/i.cer', 'https://ca.test:8443/i.cer'])(
    'accepts %s',
    (url) => {
      expect(isFetchableIssuerUrl(url)).toBe(true);
    },
  );

  it.each([
    'ftp://ca.test/i.cer',
    'file:///etc/passwd',
    'ldap://dir.test/ca',
    'not a url',
    'http://user:pw@ca.test/i.cer',
    'https://user@ca.test/i.cer',
  ])('rejects %s', (url) => {
    expect(isFetchableIssuerUrl(url)).toBe(false);
  });
});

describe('src/server-trust/domain/issuer-url.ts redirectTarget', () => {
  it('resolves a relative Location against the current URL', () => {
    expect(redirectTarget('http://ca.test/a/b.cer', '/other.cer')).toBe(
      'http://ca.test/other.cer',
    );
    expect(redirectTarget('http://ca.test/a/b.cer', 'c.cer')).toBe(
      'http://ca.test/a/c.cer',
    );
  });

  it('keeps an absolute http or https target', () => {
    expect(redirectTarget('http://ca.test/a', 'https://other.test/x')).toBe(
      'https://other.test/x',
    );
  });

  it.each([
    [undefined],
    ['ftp://ca.test/i.cer'],
    ['file:///etc/passwd'],
    ['http://user:pw@ca.test/i.cer'],
  ])('refuses %s', (location) => {
    expect(redirectTarget('http://ca.test/a', location)).toBeNull();
  });
});
