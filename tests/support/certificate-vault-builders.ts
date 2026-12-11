import type { InspectedCertificate } from '../../src/certificate-vault/domain/inspection-result.ts';
import type { VaultEntry } from '../../src/certificate-vault/domain/vault-contents.ts';

export const RIG_NOW = new Date('2026-12-03T10:00:00.000Z');

export const okInspection = (
  overrides: Partial<InspectedCertificate> = {},
): InspectedCertificate => ({
  kind: 'ok',
  subject: 'GN=ANA\nSN=GARCIA LOPEZ\nCN=GARCIA LOPEZ ANA - 12345678Z',
  issuer: 'CN=Test CA',
  validFrom: '2026-01-01T00:00:00.000Z',
  validTo: '2027-06-01T00:00:00.000Z',
  fingerprint256: 'AA:BB:CC',
  ...overrides,
});

export const vaultEntry = (
  id: string,
  overrides: Partial<VaultEntry> = {},
): VaultEntry => ({
  id,
  label: `label ${id}`,
  subject: 'CN=Someone',
  commonName: 'Someone',
  issuer: 'CN=CA',
  validFrom: '2026-01-01T00:00:00.000Z',
  validTo: '2027-06-01T00:00:00.000Z',
  fingerprint256: `FP:${id}`,
  importedAt: '2026-06-01T00:00:00.000Z',
  pfx: `pfx-${id}`,
  passphrase: `pass-${id}`,
  ...overrides,
});
