import {
  MAX_CERTIFICATE_ORIGINS,
  normalizeOrigin,
  type CertificateAssignment,
} from '../../shared/domain/certificate-assignment.ts';

const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/u;

function fail(expected: string): never {
  throw new Error(`Invalid recording: certificate must be ${expected}.`);
}

function isNormalizedOrigin(value: unknown): value is string {
  return typeof value === 'string' && normalizeOrigin(value) === value;
}

function readOrigins(value: unknown): readonly string[] {
  const isList = Array.isArray(value) && value.every(isNormalizedOrigin);
  const origins = isList ? (value as readonly string[]) : [];
  if (!isList || origins.length === 0) {
    return fail('an id and a list of normalized https origins');
  }
  if (origins.length > MAX_CERTIFICATE_ORIGINS) {
    return fail(`at most ${String(MAX_CERTIFICATE_ORIGINS)} origins`);
  }
  return [...origins];
}

/**
 * The strict read used only on `recording.json`. Unknown keys are dropped so
 * nothing but the id and the origins can ever travel further.
 */
export function parseCertificateAssignment(
  raw: unknown,
): CertificateAssignment {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return fail('an object with an id and origins');
  }
  const fields = raw as Readonly<Record<string, unknown>>;
  const id = fields['id'];
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    return fail('an id of 1 to 64 letters, digits or hyphens');
  }
  return { id, origins: readOrigins(fields['origins']) };
}
