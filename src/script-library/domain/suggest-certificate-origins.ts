import { mergeOrigins } from '../../shared/domain/certificate-assignment.ts';
import type { Recording } from '../../shared/domain/recording.ts';
import { deriveCertificateOrigins } from './derive-certificate-origins.ts';

/**
 * The origins to offer when assigning a certificate. Without an assignment the
 * sites that asked for one come first, then the sites the recording visited.
 * With an assignment its origins stay first and only requested origins are
 * added: what the recording visited was already merged when it was saved.
 */
export function suggestCertificateOrigins(
  recording: Pick<
    Recording,
    'startUrl' | 'events' | 'certificate' | 'certificateRequests'
  >,
): readonly string[] {
  const requested = recording.certificateRequests ?? [];
  if (recording.certificate !== undefined) {
    return mergeOrigins(recording.certificate.origins, requested);
  }
  return mergeOrigins(requested, deriveCertificateOrigins(recording));
}
