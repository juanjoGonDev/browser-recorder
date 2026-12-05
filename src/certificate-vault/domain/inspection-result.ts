export type InspectionFailureKind =
  'wrong-password' | 'not-a-certificate' | 'unsupported';

export interface InspectedCertificate {
  readonly kind: 'ok';
  readonly subject: string;
  readonly issuer: string;
  readonly validFrom: string;
  readonly validTo: string;
  readonly fingerprint256: string;
}

export type InspectionResult =
  InspectedCertificate | { readonly kind: InspectionFailureKind };

export const MAX_INSPECTION_OUTPUT_CHARS = 16_384;

const FAILURE_KINDS: ReadonlySet<unknown> = new Set<InspectionFailureKind>([
  'wrong-password',
  'not-a-certificate',
  'unsupported',
]);
const GARBAGE: InspectionResult = { kind: 'not-a-certificate' };
const TEXT_FIELDS = ['subject', 'issuer', 'fingerprint256'] as const;
const DATE_FIELDS = ['validFrom', 'validTo'] as const;

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value !== '';
const isDate = (value: unknown): value is string =>
  isText(value) && !Number.isNaN(Date.parse(value));

function toInspected(source: Record<string, unknown>): InspectionResult {
  if (!TEXT_FIELDS.every((field) => isText(source[field]))) return GARBAGE;
  if (!DATE_FIELDS.every((field) => isDate(source[field]))) return GARBAGE;
  return {
    kind: 'ok',
    subject: source['subject'] as string,
    issuer: source['issuer'] as string,
    validFrom: source['validFrom'] as string,
    validTo: source['validTo'] as string,
    fingerprint256: source['fingerprint256'] as string,
  };
}

/**
 * The inspector child's stdout. Anything that is not a well-formed answer is
 * `not-a-certificate`: the closed failure set has no "inspector broke" kind.
 */
export function parseInspectionResult(text: string): InspectionResult {
  if (text.length > MAX_INSPECTION_OUTPUT_CHARS) return GARBAGE;
  let value: unknown;
  try {
    value = JSON.parse(text.trim());
  } catch {
    return GARBAGE;
  }
  if (typeof value !== 'object' || value === null) return GARBAGE;
  const source = value as Record<string, unknown>;
  if (FAILURE_KINDS.has(source['kind'])) {
    return { kind: source['kind'] as InspectionFailureKind };
  }
  return source['kind'] === 'ok' ? toInspected(source) : GARBAGE;
}
