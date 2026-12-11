import { describe, expect, it } from 'vitest';

import {
  blankPicker,
  chosenCertificate,
  cycleCertificate,
  originOfStartUrl,
  preselectPicker,
  resolveAssignment,
  STALE_ASSIGNMENT_NOTICE,
  type CertificatePicker,
} from '../../../src/tui/domain/certificate-picker.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { certificateView } from '../../support/tui-fixtures.ts';

const ALPHA = certificateView('a', 'Alpha');
const EXPIRED = certificateView('x', 'Old', { status: 'expired', daysLeft: 0 });

function picker(
  index: number,
  origins: string,
  certificates = [ALPHA, EXPIRED],
): CertificatePicker {
  return {
    certificates,
    certificateIndex: index,
    origins: emptyField(origins),
  };
}

describe('src/tui/domain/certificate-picker.ts', () => {
  it('starts on "No certificate" with nothing to pick from', () => {
    expect(blankPicker()).toEqual({
      certificates: [],
      certificateIndex: 0,
      origins: emptyField(),
    });
    expect(chosenCertificate(blankPicker())).toBeNull();
  });

  it('cycles through "No certificate" and every certificate, wrapping', () => {
    const start = picker(0, '');
    const next = cycleCertificate(start, 1);
    expect(chosenCertificate(next)).toBe(ALPHA);
    expect(chosenCertificate(cycleCertificate(next, 1))).toBe(EXPIRED);
    expect(chosenCertificate(cycleCertificate(next, 2))).toBeNull();
    expect(chosenCertificate(cycleCertificate(start, -1))).toBe(EXPIRED);
  });

  it('keeps a picker with no certificates on "No certificate"', () => {
    const empty = cycleCertificate(blankPicker(), 1);
    expect(empty.certificateIndex).toBe(0);
  });

  describe('preselectPicker', () => {
    it('shows the suggested origins in the order the service gave, requests first', () => {
      const { picker: result, notice } = preselectPicker({
        certificates: [ALPHA],
        current: undefined,
        suggested: ['https://a.test', 'https://b.test'],
      });
      expect(result.certificateIndex).toBe(0);
      expect(result.origins.value).toBe('https://a.test https://b.test');
      expect(notice).toBeNull();
    });

    it('preselects the assigned certificate and shows the suggestion, stored origins first', () => {
      const { picker: result, notice } = preselectPicker({
        certificates: [EXPIRED, ALPHA],
        current: {
          id: 'a',
          origins: ['https://stored.test'],
          label: 'Alpha',
          status: 'valid',
          daysLeft: 300,
        },
        suggested: ['https://stored.test', 'https://c.test'],
      });
      expect(chosenCertificate(result)).toBe(ALPHA);
      expect(result.origins.value).toBe('https://stored.test https://c.test');
      expect(notice).toBeNull();
    });

    it('preselects "No certificate" and flags a stale assignment', () => {
      const { picker: result, notice } = preselectPicker({
        certificates: [ALPHA],
        current: {
          id: 'gone',
          origins: ['https://stored.test'],
          label: null,
          status: 'missing',
          daysLeft: null,
        },
        suggested: ['https://stored.test', 'https://c.test'],
      });
      expect(result.certificateIndex).toBe(0);
      expect(result.origins.value).toBe('https://stored.test https://c.test');
      expect(notice).toBe(STALE_ASSIGNMENT_NOTICE);
    });
  });

  describe('resolveAssignment', () => {
    it('means no assignment for "No certificate", whatever the origins say', () => {
      expect(resolveAssignment(picker(0, 'not a url'))).toEqual({
        kind: 'ok',
        assignment: null,
      });
    });

    it('normalizes origins: paths stripped, separators, duplicates removed', () => {
      const text =
        'https://a.test/login https://b.test:8443/x?y=1, https://a.test';
      expect(resolveAssignment(picker(1, text))).toEqual({
        kind: 'ok',
        assignment: {
          id: 'a',
          origins: ['https://a.test', 'https://b.test:8443'],
        },
      });
    });

    it.each([
      ['http://insecure.test', /https/u],
      ['not a url', /valid/u],
      ['https://*.corp.test', /wildcard hosts are not allowed/iu],
      ['https://a.test https://app.*.test', /wildcard hosts are not allowed/iu],
      ['', /at least one origin/u],
    ])('refuses the origins %j with an inline message', (text, message) => {
      const outcome = resolveAssignment(picker(1, text));
      expect(outcome.kind).toBe('error');
      expect(outcome.kind === 'error' && outcome.message).toMatch(message);
    });

    it('refuses more than 32 distinct origins', () => {
      const many = Array.from(
        { length: 33 },
        (_, index) => `https://h${String(index)}.test`,
      ).join(' ');
      const outcome = resolveAssignment(picker(1, many));
      expect(outcome.kind === 'error' && outcome.message).toMatch(/32/u);
      const limit = many.split(' ').slice(0, 32).join(' ');
      expect(resolveAssignment(picker(1, limit)).kind).toBe('ok');
    });

    it('refuses an expired certificate and names it', () => {
      const outcome = resolveAssignment(picker(2, 'https://a.test'));
      expect(outcome.kind === 'error' && outcome.message).toBe(
        'The certificate "Old" is expired.',
      );
    });
  });

  it('derives the https origin of a start URL, empty otherwise', () => {
    expect(originOfStartUrl('https://portal.example.test/login')).toBe(
      'https://portal.example.test',
    );
    expect(originOfStartUrl('  https://a.test:8443/x?y=1 ')).toBe(
      'https://a.test:8443',
    );
    expect(originOfStartUrl('http://a.test')).toBe('');
    expect(originOfStartUrl('')).toBe('');
    expect(originOfStartUrl('not a url')).toBe('');
  });
});
