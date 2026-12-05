import { X509Certificate } from 'node:crypto';
import type {
  CertificateInspector,
  InspectedCertificate,
} from '../application/ports/certificate-inspector.ts';

const PEM_BLOCK =
  /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/gu;

/**
 * The one certificate block of a text. What comes before it is ignored (RFC
 * 7468 explanatory text, OpenSSL "Bag Attributes", a byte order mark), because
 * PEM readers skip it. After it only whitespace may follow, and a second block
 * is refused: Node parses the first certificate and ignores the rest.
 */
function singlePemBlock(text: string): string | null {
  const blocks = text.match(PEM_BLOCK) ?? [];
  const [block] = blocks;
  if (blocks.length !== 1 || block === undefined) return null;
  const rest = text.slice(text.indexOf(block) + block.length);
  return rest.trim() === '' ? block : null;
}

function fromPem(text: string): X509Certificate | null {
  const block = singlePemBlock(text);
  return block === null ? null : new X509Certificate(block);
}

/** Exactly one DER certificate: bytes that Node would only partly read are no certificate. */
function fromDer(encoded: Uint8Array): X509Certificate | null {
  const certificate = new X509Certificate(encoded);
  return certificate.raw.equals(encoded) ? certificate : null;
}

function fromBytes(encoded: Uint8Array): X509Certificate | null {
  try {
    const certificate = fromDer(encoded);
    if (certificate !== null) return certificate;
  } catch {
    // Not DER: it may still be PEM bytes.
  }
  return fromPem(Buffer.from(encoded).toString('latin1'));
}

function parse(encoded: Uint8Array | string): X509Certificate | null {
  try {
    return typeof encoded === 'string' ? fromPem(encoded) : fromBytes(encoded);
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
