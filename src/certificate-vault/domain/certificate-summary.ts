import { computeStatus, type CertificateStatus } from './certificate-status.ts';
import type { VaultEntry } from './vault-contents.ts';

/** What the rest of the app may know about a certificate: never a secret. */
export interface CertificateSummary {
  readonly id: string;
  readonly label: string;
  readonly commonName: string;
  readonly issuer: string;
  readonly validFrom: string;
  readonly validTo: string;
  readonly fingerprint256: string;
  readonly importedAt: string;
  readonly status: CertificateStatus;
  readonly daysLeft: number;
}

export function summarizeEntry(
  entry: VaultEntry,
  now: Date,
): CertificateSummary {
  const { status, daysLeft } = computeStatus(entry.validTo, now);
  return {
    id: entry.id,
    label: entry.label,
    commonName: entry.commonName,
    issuer: entry.issuer,
    validFrom: entry.validFrom,
    validTo: entry.validTo,
    fingerprint256: entry.fingerprint256,
    importedAt: entry.importedAt,
    status,
    daysLeft,
  };
}
