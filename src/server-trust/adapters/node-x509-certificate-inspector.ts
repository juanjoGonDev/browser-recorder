import { X509Certificate } from 'node:crypto';
import type {
  CertificateInspector,
  InspectedCertificate,
} from '../application/ports/certificate-inspector.ts';

function parse(encoded: Uint8Array | string): X509Certificate | null {
  try {
    return new X509Certificate(encoded);
  } catch {
    return null;
  }
}

/** `issuer` issued `subject` only when its name and its key both say so. */
function issues(issuer: X509Certificate, subject: X509Certificate): boolean {
  try {
    return subject.checkIssued(issuer) && subject.verify(issuer.publicKey);
  } catch {
    return false;
  }
}

export function createNodeCertificateInspector(): CertificateInspector {
  const certificates = new WeakMap<InspectedCertificate, X509Certificate>();
  return {
    inspect(encoded) {
      const certificate = parse(encoded);
      if (certificate === null) return null;
      const inspected: InspectedCertificate = {
        facts: {
          fingerprint256: certificate.fingerprint256,
          // `ca` is separate from the name check: checkIssued ignores CA:TRUE.
          isCa: certificate.ca,
          validFrom: new Date(certificate.validFrom),
          validTo: new Date(certificate.validTo),
          infoAccess: certificate.infoAccess,
          pem: certificate.toString(),
        },
        isIssuerOf(subject) {
          const other = certificates.get(subject);
          return other !== undefined && issues(certificate, other);
        },
      };
      certificates.set(inspected, certificate);
      return inspected;
    },
  };
}
