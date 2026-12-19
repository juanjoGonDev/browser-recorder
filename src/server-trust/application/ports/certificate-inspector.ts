import type { CertificateFacts } from '../../domain/certificate-facts.ts';

export interface InspectedCertificate {
  readonly facts: CertificateFacts;
  /** True when this certificate's name and key both verify `subject`. */
  isIssuerOf(subject: InspectedCertificate): boolean;
}

export interface CertificateInspector {
  /** DER or PEM; null when the bytes are not exactly one certificate. */
  inspect(encoded: Uint8Array | string): InspectedCertificate | null;
}
