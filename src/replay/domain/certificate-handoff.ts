import type { ClientCertificateHandoff } from '../../shared/domain/client-certificate.ts';

const HANDOFF_VERSION = 1;

/**
 * The one stdin line an assigned script reads first. JSON escapes every
 * newline inside a value, so the line ends only at its final `\n`.
 */
export function serializeHandoffLine(
  certificate: ClientCertificateHandoff,
): string {
  return `${JSON.stringify({
    version: HANDOFF_VERSION,
    certificate: {
      label: certificate.label,
      pfx: certificate.pfxBase64,
      passphrase: certificate.passphrase,
      origins: certificate.origins,
      extraCaCertificates: certificate.extraCaCertificates,
    },
  })}\n`;
}
