import { describe, expect, it } from 'vitest';
import {
  MAX_CERTIFICATE_ORIGINS,
  mergeOrigins,
  normalizeOrigin,
  parseOriginsText,
} from '../../../src/shared/domain/certificate-assignment.ts';

const distinctOrigins = (count: number): string[] =>
  Array.from(
    { length: count },
    (_unused, index) => `https://host${String(index)}.test`,
  );

describe('src/shared/domain/certificate-assignment.ts', () => {
  describe('normalizeOrigin', () => {
    it('lowercases, drops the default port and strips path, query and fragment', () => {
      expect(normalizeOrigin('HTTPS://A.test:443/path?q=1#f')).toBe(
        'https://a.test',
      );
    });

    it('keeps a non-default port', () => {
      expect(normalizeOrigin('https://B.test:8443/x?y=1')).toBe(
        'https://b.test:8443',
      );
    });

    it('fails for http and for text that is not a URL', () => {
      expect(normalizeOrigin('http://a.test')).toBeNull();
      expect(normalizeOrigin('not a url')).toBeNull();
      expect(normalizeOrigin('a.test')).toBeNull();
    });

    // The engine looks a certificate up by the exact origin of each request,
    // so a pattern would never be offered.
    it('fails for a wildcard host, wherever the star is', () => {
      expect(normalizeOrigin('https://*.corp.test')).toBeNull();
      expect(normalizeOrigin('https://app.*.test')).toBeNull();
      expect(normalizeOrigin('https://*')).toBeNull();
    });
  });

  describe('parseOriginsText', () => {
    it('accepts commas and whitespace, strips paths and de-duplicates', () => {
      expect(
        parseOriginsText(
          'https://a.test/login https://b.test:8443/x?y=1, https://a.test',
        ),
      ).toEqual({
        isValid: true,
        origins: ['https://a.test', 'https://b.test:8443'],
      });
    });

    it('reports an empty field', () => {
      expect(parseOriginsText('')).toEqual({ isValid: false, error: 'empty' });
      expect(parseOriginsText(' , \n ')).toEqual({
        isValid: false,
        error: 'empty',
      });
    });

    it('reports a non-https entry', () => {
      expect(parseOriginsText('https://a.test http://insecure.test')).toEqual({
        isValid: false,
        error: 'not-https',
      });
    });

    it('reports a wildcard entry as a wildcard origin, not as an unparsable one', () => {
      expect(parseOriginsText('https://a.test https://*.corp.test')).toEqual({
        isValid: false,
        error: 'wildcard-origin',
      });
    });

    it('reports an unparsable entry', () => {
      expect(parseOriginsText('not a url')).toEqual({
        isValid: false,
        error: 'invalid-origin',
      });
    });

    it('accepts exactly 32 distinct origins and rejects 33', () => {
      const thirtyTwo = distinctOrigins(MAX_CERTIFICATE_ORIGINS);

      expect(parseOriginsText(thirtyTwo.join(' '))).toEqual({
        isValid: true,
        origins: thirtyTwo,
      });
      expect(parseOriginsText(distinctOrigins(33).join(' '))).toEqual({
        isValid: false,
        error: 'too-many',
      });
    });

    it('counts duplicates once toward the cap', () => {
      const text = [...distinctOrigins(32), 'https://host0.test/again'].join(
        ' ',
      );

      expect(parseOriginsText(text).isValid).toBe(true);
    });
  });

  describe('mergeOrigins', () => {
    it('keeps the user entries first and drops duplicates', () => {
      expect(
        mergeOrigins(['https://a.test'], ['https://b.test', 'https://a.test']),
      ).toEqual(['https://a.test', 'https://b.test']);
    });

    it('caps 30 user origins plus 5 derived ones at 32, keeping the first two derived', () => {
      const user = distinctOrigins(30);
      const derived = [
        'https://d1.test',
        'https://d2.test',
        'https://d3.test',
        'https://d4.test',
        'https://d5.test',
      ];

      const merged = mergeOrigins(user, derived);

      expect(merged).toHaveLength(MAX_CERTIFICATE_ORIGINS);
      expect(merged.slice(0, 30)).toEqual(user);
      expect(merged.slice(30)).toEqual(['https://d1.test', 'https://d2.test']);
    });
  });
});
