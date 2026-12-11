import {
  mergeOrigins,
  normalizeOrigin,
} from '../../shared/domain/certificate-assignment.ts';

function originOf(entry: unknown): string | null {
  return typeof entry === 'string' ? normalizeOrigin(entry) : null;
}

/**
 * The lenient read of `certificateRequests`. The field is informational, so
 * nothing in it may make a recording invalid: a value that is not a list gives
 * none, and bad entries are dropped. Valid entries become origins, without
 * repeats, capped like an assignment.
 */
export function parseCertificateRequests(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) return [];
  const origins = (raw as readonly unknown[])
    .map(originOf)
    .filter((origin): origin is string => origin !== null);
  return mergeOrigins(origins, []);
}
