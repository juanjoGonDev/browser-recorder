import { describe, expect, it } from 'vitest';
import {
  isUsableIssuer,
  type CertificateFacts,
} from '../../../../src/server-trust/domain/certificate-facts.ts';

const FROM = new Date('2026-01-01T00:00:00.000Z');
const TO = new Date('2027-01-01T00:00:00.000Z');

function facts(overrides: Partial<CertificateFacts> = {}): CertificateFacts {
  return {
    fingerprint256: 'AA',
    isCa: true,
    validFrom: FROM,
    validTo: TO,
    infoAccess: undefined,
    pem: 'PEM',
    ...overrides,
  };
}

describe('src/server-trust/domain/certificate-facts.ts isUsableIssuer', () => {
  it('refuses a certificate that is not a CA', () => {
    expect(isUsableIssuer(facts({ isCa: false }), FROM)).toBe(false);
  });

  it('accepts a CA exactly at validFrom and exactly at validTo', () => {
    expect(isUsableIssuer(facts(), FROM)).toBe(true);
    expect(isUsableIssuer(facts(), TO)).toBe(true);
  });

  it('refuses one millisecond before validFrom and after validTo', () => {
    expect(isUsableIssuer(facts(), new Date(FROM.getTime() - 1))).toBe(false);
    expect(isUsableIssuer(facts(), new Date(TO.getTime() + 1))).toBe(false);
  });
});
