import { describe, expect, it } from 'vitest';
import { suggestCertificateOrigins } from '../../../src/script-library/domain/suggest-certificate-origins.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { recordingOf } from '../../support/golden-recordings.ts';

function visiting(...origins: string[]): Recording['events'] {
  return origins.map((origin, index) => ({
    kind: 'goto' as const,
    pageId: 'page1' as const,
    offsetMs: index,
    url: `${origin}/`,
  }));
}

function recording(overrides: Partial<Recording>, ...visited: string[]) {
  return recordingOf(visiting(...visited), { startUrl: null, ...overrides });
}

function origins(prefix: string, count: number): string[] {
  return Array.from(
    { length: count },
    (_unused, index) => `https://${prefix}${String(index)}.test`,
  );
}

describe('src/script-library/domain/suggest-certificate-origins.ts', () => {
  describe('without a stored assignment', () => {
    it('puts the requested origins before the derived ones', () => {
      const subject = recording(
        { certificateRequests: ['https://c.test'] },
        'https://a.test',
        'https://c.test',
      );
      expect(suggestCertificateOrigins(subject)).toEqual([
        'https://c.test',
        'https://a.test',
      ]);
    });

    it('is only the derived origins when nothing was requested', () => {
      expect(
        suggestCertificateOrigins(recording({}, 'https://a.test')),
      ).toEqual(['https://a.test']);
    });

    it('keeps all 30 requested origins first when the cap cuts the derived ones', () => {
      const requested = origins('req', 30);
      const subject = recording(
        { certificateRequests: requested },
        ...origins('derived', 5),
      );
      const result = suggestCertificateOrigins(subject);
      expect(result).toHaveLength(32);
      expect(result.slice(0, 30)).toEqual(requested);
      expect(result.slice(30)).toEqual(origins('derived', 2));
    });
  });

  describe('with a stored assignment', () => {
    const stored = { id: 'c1', origins: ['https://a.test'] };

    it('puts the stored origins first, then requested ones, never derived ones', () => {
      const subject = recording(
        {
          certificate: stored,
          certificateRequests: ['https://c.test', 'https://a.test'],
        },
        'https://b.test',
      );
      expect(suggestCertificateOrigins(subject)).toEqual([
        'https://a.test',
        'https://c.test',
      ]);
    });

    it('is just the stored origins when nothing was requested', () => {
      const subject = recording({ certificate: stored }, 'https://b.test');
      expect(suggestCertificateOrigins(subject)).toEqual(['https://a.test']);
    });

    it('keeps 31 stored origins and only the first requested one', () => {
      const subject = recording({
        certificate: { id: 'c1', origins: origins('stored', 31) },
        certificateRequests: origins('req', 3),
      });
      const result = suggestCertificateOrigins(subject);
      expect(result).toHaveLength(32);
      expect(result.slice(0, 31)).toEqual(origins('stored', 31));
      expect(result[31]).toBe('https://req0.test');
    });
  });
});
