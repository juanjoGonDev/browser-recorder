import type { ClientCertificateHandoff } from '../../../shared/domain/client-certificate.ts';
import type { Recording } from '../../../shared/domain/recording.ts';

/**
 * Decrypts the certificate a recording is assigned to, or answers `null` for an
 * unassigned recording. Rejects with a typed, secret-free failure.
 */
export interface ClientCertificateSource {
  handoffFor(recording: Recording): Promise<ClientCertificateHandoff | null>;
}
