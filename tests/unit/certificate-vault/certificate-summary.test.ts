import { describe, expect, it } from 'vitest';
import { summarizeEntry } from '../../../src/certificate-vault/domain/certificate-summary.ts';
import type { VaultEntry } from '../../../src/certificate-vault/domain/vault-contents.ts';

const entry: VaultEntry = {
  id: 'id-1',
  label: 'FNMT',
  subject: 'CN=Someone',
  commonName: 'Someone',
  issuer: 'CN=CA',
  validFrom: '2026-01-01T00:00:00.000Z',
  validTo: '2027-01-02T00:00:00.000Z',
  fingerprint256: 'AA:BB',
  importedAt: '2026-06-01T00:00:00.000Z',
  pfx: 'c2VjcmV0cGZ4',
  passphrase: 'hunter2',
};

describe('src/certificate-vault/domain/certificate-summary.ts', () => {
  it('describes an entry with its status and no secret', () => {
    const summary = summarizeEntry(entry, new Date('2026-12-03T00:00:00Z'));

    expect(summary).toEqual({
      id: 'id-1',
      label: 'FNMT',
      commonName: 'Someone',
      issuer: 'CN=CA',
      validFrom: '2026-01-01T00:00:00.000Z',
      validTo: '2027-01-02T00:00:00.000Z',
      fingerprint256: 'AA:BB',
      importedAt: '2026-06-01T00:00:00.000Z',
      status: 'expiring-soon',
      daysLeft: 30,
    });
    expect(JSON.stringify(summary)).not.toContain('hunter2');
    expect(JSON.stringify(summary)).not.toContain('c2VjcmV0cGZ4');
  });

  it('reports expired entries', () => {
    expect(summarizeEntry(entry, new Date('2027-02-01T00:00:00Z')).status).toBe(
      'expired',
    );
  });
});
