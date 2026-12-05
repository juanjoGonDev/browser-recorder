import { X509Certificate } from 'node:crypto';
import type {
  CertificateInspector,
  InspectedCertificate,
} from '../application/ports/certificate-inspector.ts';

const PEM_BLOCK =
  /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/gu;

function isSinglePem(text: string): boolean {
  const blocks = text.match(PEM_BLOCK) ?? [];
  return blocks.length === 1 && text.replace(PEM_BLOCK, '').trim() === '';
}

/**
 * Node parses the first certificate and ignores what follows it, so the input
 * must be that certificate and nothing else: its exact DER, or a single PEM
 * block with only whitespace around it, as text or as bytes.
 */
function isWhole(certificate: X509Certificate, encoded: Uint8Array | string) {
  if (typeof encoded === 'string') return isSinglePem(encoded);
  if (certificate.raw.equals(encoded)) return true;
  return isSinglePem(Buffer.from(encoded).toString('latin1'));
}

function parse(encoded: Uint8Array | string): X509Certificate | null {
  try {
    const certificate = new X509Certificate(encoded);
    return isWhole(certificate, encoded) ? certificate : null;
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
