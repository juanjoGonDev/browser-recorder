import type { ClientCertificateHandoff } from '../../../shared/domain/client-certificate.ts';
import type { Recording } from '../../../shared/domain/recording.ts';

/** A decrypted certificate ready for a launch, plus the cautions to show. */
export interface PreparedCertificate {
  readonly handoff: ClientCertificateHandoff;
  /** Secret-free one-line cautions, such as an approaching expiry. */
  readonly warnings: readonly string[];
}

/**
 * Decrypts the certificate a recording is assigned to, or answers `null` for an
 * unassigned recording. Rejects with a typed, secret-free failure.
 */
export interface ClientCertificateSource {
  handoffFor(recording: Recording): Promise<PreparedCertificate | null>;
}
