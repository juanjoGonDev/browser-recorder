/** The closed set of failures an import can end with. */
export const IMPORT_FAILURE_KINDS = [
  'wrong-password',
  'not-a-certificate',
  'unsupported',
  'file-missing',
  'file-denied',
  'file-too-large',
  'duplicate',
  'invalid-label',
  'keystore-unavailable',
  'key-missing',
  'vault-unreadable',
] as const;

/** The failures a recording, a replay or the CLI can hit when using a certificate. */
export const USE_FAILURE_KINDS = [
  'certificate-missing',
  'certificate-expired',
  'vault-unreadable',
  'key-missing',
  'keystore-unavailable',
  'legacy-provider-unavailable',
] as const;

/** Recording runs Patchright in-process, so it alone can be refused for DEBUG. */
export const RECORDING_ONLY_FAILURE_KIND = 'debug-logging-enabled';

export const KEYSTORE_REASONS = [
  'tool-missing',
  'locked',
  'denied',
  'timed-out',
  'failed',
  'verify-mismatch',
] as const;

export type KeystoreReason = (typeof KEYSTORE_REASONS)[number];

/** `format` is a bad shape; `collision` is a clash with another label. */
export type LabelProblem = 'format' | 'collision';

export type PlainFailureKind =
  | 'wrong-password'
  | 'not-a-certificate'
  | 'unsupported'
  | 'file-missing'
  | 'file-denied'
  | 'file-too-large'
  | 'key-missing'
  | 'vault-unreadable'
  | 'certificate-missing'
  | 'certificate-expired'
  | 'legacy-provider-unavailable'
  | typeof RECORDING_ONLY_FAILURE_KIND;

export type VaultFailureDetail =
  | { readonly kind: PlainFailureKind }
  | { readonly kind: 'duplicate'; readonly label: string }
  | {
      readonly kind: 'invalid-label';
      readonly problem: LabelProblem;
      readonly label: string;
    }
  | {
      readonly kind: 'keystore-unavailable';
      readonly reason: KeystoreReason;
    };

/**
 * Thrown by the vault for every typed failure. The error message is only the
 * kind: a secret can never leak through `message`.
 */
export class VaultFailure extends Error {
  readonly failure: VaultFailureDetail;

  constructor(failure: VaultFailureDetail) {
    super(failure.kind);
    this.name = 'VaultFailure';
    this.failure = failure;
  }
}

export function isVaultFailure(value: unknown): value is VaultFailure {
  return value instanceof VaultFailure;
}
