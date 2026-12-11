import { describe, expect, it } from 'vitest';
import {
  addCertificateRequest,
  certificateRequestOrigin,
} from '../../../src/recording-capture/domain/certificate-requests.ts';

const NEEDED = 'net::ERR_SSL_CLIENT_AUTH_CERT_NEEDED';
const BAD = 'net::ERR_BAD_SSL_CLIENT_AUTH_CERT';

describe('src/recording-capture/domain/certificate-requests.ts', () => {
  describe('certificateRequestOrigin', () => {
    it.each([
      ['https://secure.test/app', NEEDED, 'https://secure.test'],
      ['HTTPS://Secure.test:443/x?y=1#z', BAD, 'https://secure.test'],
      ['https://secure.test:8443/x', BAD, 'https://secure.test:8443'],
      ['https://other.test/path', NEEDED, 'https://other.test'],
    ])('yields the origin of %s for %s', (url, errorText, expected) => {
      expect(certificateRequestOrigin(url, errorText)).toBe(expected);
    });

    it.each([
      'net::ERR_CONNECTION_REFUSED',
      'net::ERR_CERT_AUTHORITY_INVALID',
      `x${BAD}`,
      `${NEEDED} (details)`,
      '',
    ])('ignores the error text %j', (errorText) => {
      expect(certificateRequestOrigin('https://secure.test', errorText)).toBe(
        null,
      );
    });

    it('ignores a URL that is not https', () => {
      expect(certificateRequestOrigin('http://plain.test/x', BAD)).toBe(null);
    });

    it('ignores an unparsable URL without throwing', () => {
      expect(certificateRequestOrigin('not a url', BAD)).toBe(null);
    });
  });

  describe('addCertificateRequest', () => {
    const none: readonly string[] = [];

    it('appends origins in first-seen order', () => {
      const first = addCertificateRequest(none, 'https://a.test', none);
      expect(addCertificateRequest(first, 'https://b.test', none)).toEqual([
        'https://a.test',
        'https://b.test',
      ]);
    });

    it('returns the same array for a repeated origin', () => {
      const requests = ['https://a.test', 'https://b.test'];
      expect(addCertificateRequest(requests, 'https://a.test', none)).toBe(
        requests,
      );
    });

    it('skips an origin the launch already covers', () => {
      const requests = ['https://a.test'];
      expect(
        addCertificateRequest(requests, 'https://c.test', ['https://c.test']),
      ).toBe(requests);
    });

    it('keeps collecting after a covered origin was skipped', () => {
      const covered = ['https://c.test'];
      const skipped = addCertificateRequest(none, 'https://c.test', covered);
      expect(addCertificateRequest(skipped, 'https://d.test', covered)).toEqual(
        ['https://d.test'],
      );
    });

    it('stops at the limit and returns the same array', () => {
      let requests: readonly string[] = none;
      for (let index = 0; index < 70; index += 1) {
        requests = addCertificateRequest(
          requests,
          `https://site${String(index)}.test`,
          none,
        );
      }
      expect(requests).toHaveLength(64);
      expect(requests[0]).toBe('https://site0.test');
      expect(requests[63]).toBe('https://site63.test');
      expect(addCertificateRequest(requests, 'https://late.test', none)).toBe(
        requests,
      );
    });
  });
});
