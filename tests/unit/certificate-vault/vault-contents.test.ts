import { describe, expect, it } from 'vitest';
import {
  findByFingerprint,
  parseContents,
  serializeContents,
  type VaultEntry,
} from '../../../src/certificate-vault/domain/vault-contents.ts';
import { VaultFailure } from '../../../src/certificate-vault/domain/vault-errors.ts';

const entry = (id: string, fingerprint256: string): VaultEntry => ({
  id,
  label: `label ${id}`,
  subject: 'CN=Someone',
  commonName: 'Someone',
  issuer: 'CN=CA',
  validFrom: '2026-01-01T00:00:00.000Z',
  validTo: '2027-01-01T00:00:00.000Z',
  fingerprint256,
  importedAt: '2026-06-01T00:00:00.000Z',
  pfx: 'cGZ4',
  passphrase: 'secret',
});

describe('src/certificate-vault/domain/vault-contents.ts', () => {
  it('round-trips the entries', () => {
    const contents = { entries: [entry('1', 'AA:BB'), entry('2', 'CC:DD')] };

    expect(parseContents(serializeContents(contents))).toEqual(contents);
  });

  it('round-trips an empty list', () => {
    expect(parseContents(serializeContents({ entries: [] }))).toEqual({
      entries: [],
    });
  });

  it('treats malformed payloads as an unreadable vault', () => {
    const bad = [
      '{nope',
      '[]',
      '{}',
      '{"entries":{}}',
      '{"entries":[{"id":"1"}]}',
      JSON.stringify({ entries: [{ ...entry('1', 'AA'), pfx: 5 }] }),
    ];

    for (const text of bad) {
      expect(() => parseContents(text)).toThrow(VaultFailure);
    }
  });

  it('finds an entry by fingerprint regardless of case', () => {
    const entries = [entry('1', 'AA:BB'), entry('2', 'CC:DD')];

    expect(findByFingerprint(entries, 'cc:dd')?.id).toBe('2');
    expect(findByFingerprint(entries, 'EE:FF')).toBeUndefined();
  });
});
