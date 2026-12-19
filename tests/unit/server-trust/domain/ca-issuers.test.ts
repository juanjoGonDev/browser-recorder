import { describe, expect, it } from 'vitest';
import { caIssuersUrls } from '../../../../src/server-trust/domain/ca-issuers.ts';

describe('src/server-trust/domain/ca-issuers.ts', () => {
  it('reads one CA Issuers URL', () => {
    expect(caIssuersUrls('CA Issuers - URI:http://ca.test/i.cer')).toEqual([
      'http://ca.test/i.cer',
    ]);
  });

  it('keeps several URLs in order and ignores an OCSP entry between them', () => {
    const info = [
      'CA Issuers - URI:http://a.test/1.cer',
      'OCSP - URI:http://ocsp.test',
      'CA Issuers - URI:https://b.test/2.cer',
    ].join('\n');
    expect(caIssuersUrls(info)).toEqual([
      'http://a.test/1.cer',
      'https://b.test/2.cer',
    ]);
  });

  it('gives nothing for an OCSP-only value', () => {
    expect(caIssuersUrls('OCSP - URI:http://ocsp.test\n')).toEqual([]);
  });

  it('gives nothing when there is no AIA extension', () => {
    expect(caIssuersUrls(undefined)).toEqual([]);
  });

  it('unquotes the JSON-quoted values Node prints for special characters', () => {
    expect(caIssuersUrls('CA Issuers - URI:"http://ca.test/i,1.cer"')).toEqual([
      'http://ca.test/i,1.cer',
    ]);
    expect(
      caIssuersUrls('CA Issuers - "URI:http://ca.test/other.cer"'),
    ).toEqual(['http://ca.test/other.cer']);
  });

  it('skips ldap URLs and URLs with credentials', () => {
    const info = [
      'CA Issuers - URI:ldap://dir.test/ca',
      'CA Issuers - URI:http://user:pw@ca.test/i.cer',
      'CA Issuers - DNS:ca.test',
      'CA Issuers - URI:http://ok.test/i.cer',
    ].join('\n');
    expect(caIssuersUrls(info)).toEqual(['http://ok.test/i.cer']);
  });

  it('returns only the first five fetchable URLs of seven', () => {
    const info = Array.from(
      { length: 7 },
      (_, index) => `CA Issuers - URI:http://ca.test/${String(index)}.cer`,
    ).join('\n');
    expect(caIssuersUrls(info)).toEqual([
      'http://ca.test/0.cer',
      'http://ca.test/1.cer',
      'http://ca.test/2.cer',
      'http://ca.test/3.cer',
      'http://ca.test/4.cer',
    ]);
  });

  it('does not spend one of the five slots on a URL it cannot fetch', () => {
    const info = [
      'CA Issuers - URI:ldap://dir.test/ca',
      ...Array.from(
        { length: 5 },
        (_, index) => `CA Issuers - URI:http://ca.test/${String(index)}.cer`,
      ),
    ].join('\n');
    expect(caIssuersUrls(info)).toHaveLength(5);
    expect(caIssuersUrls(info)[4]).toBe('http://ca.test/4.cer');
  });
});
