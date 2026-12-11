import { describe, expect, it } from 'vitest';
import { parseCertificateRequests } from '../../../src/script-library/domain/parse-certificate-requests.ts';

function distinctOrigins(count: number): string[] {
  return Array.from(
    { length: count },
    (_unused, index) => `https://site${String(index)}.test`,
  );
}

describe('src/script-library/domain/parse-certificate-requests.ts', () => {
  it.each([
    ['a string', 'https://a.test'],
    ['a number', 3],
    ['an object', { 0: 'https://a.test' }],
    ['null', null],
    ['undefined', undefined],
  ])('reads %s as no requests', (_label, raw) => {
    expect(parseCertificateRequests(raw)).toEqual([]);
  });

  it('drops entries that are not strings or not https URLs', () => {
    expect(
      parseCertificateRequests([
        'https://a.test',
        7,
        'http://b.test',
        'not a url',
        '',
        'https://c.test',
      ]),
    ).toEqual(['https://a.test', 'https://c.test']);
  });

  it('normalizes to the origin and removes repeats in first-seen order', () => {
    expect(
      parseCertificateRequests([
        'HTTPS://A.test:443/x',
        'https://a.test',
        'https://b.test',
        'https://B.test:8443/y?z=1#f',
      ]),
    ).toEqual(['https://a.test', 'https://b.test', 'https://b.test:8443']);
  });

  it('keeps the first 32 distinct origins', () => {
    const parsed = parseCertificateRequests(distinctOrigins(40));
    expect(parsed).toEqual(distinctOrigins(32));
  });

  it.each([[[]], [[1, 'http://a.test', 'nope']]])(
    'reads %j as no requests',
    (raw) => {
      expect(parseCertificateRequests(raw)).toEqual([]);
    },
  );
});
