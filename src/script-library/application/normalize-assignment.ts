import {
  MAX_CERTIFICATE_ORIGINS,
  normalizeOrigin,
  type CertificateAssignment,
} from '../../shared/domain/certificate-assignment.ts';

/**
 * The write-side rules: origins are cleaned up rather than rejected for their
 * path or case, but anything that is not one exact https origin fails before a
 * file is touched.
 */
export function normalizeAssignment(
  assignment: CertificateAssignment,
): CertificateAssignment {
  const origins = new Set<string>();
  for (const entry of assignment.origins) {
    const origin = normalizeOrigin(entry);
    if (origin === null) {
      throw new Error(`"${entry}" is not an exact https origin.`);
    }
    origins.add(origin);
  }
  if (origins.size === 0) {
    throw new Error('Give at least one https origin.');
  }
  if (origins.size > MAX_CERTIFICATE_ORIGINS) {
    throw new Error(
      `A certificate can have at most ${String(MAX_CERTIFICATE_ORIGINS)} origins.`,
    );
  }
  return { id: assignment.id, origins: [...origins] };
}
