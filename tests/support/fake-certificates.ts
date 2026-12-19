import type {
  CertificateInspector,
  InspectedCertificate,
} from '../../src/server-trust/application/ports/certificate-inspector.ts';

/** A certificate described by names, so the walk can be tested without crypto. */
export interface FakeCertificate {
  readonly name: string;
  readonly issuer: string;
  readonly isCa?: boolean;
  readonly validFrom?: string;
  readonly validTo?: string;
  readonly aia?: readonly string[];
}

export const NOW = new Date('2026-06-01T00:00:00.000Z');
const LONG_AGO = '2000-01-01T00:00:00.000Z';
const FAR_AHEAD = '2100-01-01T00:00:00.000Z';

export function fakeText(certificate: FakeCertificate): string {
  return JSON.stringify(certificate);
}

export function fakeBytes(certificate: FakeCertificate): Uint8Array {
  return new TextEncoder().encode(fakeText(certificate));
}

function parse(encoded: Uint8Array | string): FakeCertificate | null {
  const text =
    typeof encoded === 'string' ? encoded : new TextDecoder().decode(encoded);
  try {
    const value = JSON.parse(text) as Partial<FakeCertificate>;
    return typeof value.name === 'string' && typeof value.issuer === 'string'
      ? (value as FakeCertificate)
      : null;
  } catch {
    return null;
  }
}

/** Certificates whose issuer relation is `subject.issuer === issuer.name`. */
export function createFakeInspector(): CertificateInspector {
  const described = new WeakMap<InspectedCertificate, FakeCertificate>();
  return {
    inspect(encoded) {
      const certificate = parse(encoded);
      if (certificate === null) return null;
      const inspected: InspectedCertificate = {
        facts: {
          fingerprint256: certificate.name,
          isCa: certificate.isCa ?? true,
          validFrom: new Date(certificate.validFrom ?? LONG_AGO),
          validTo: new Date(certificate.validTo ?? FAR_AHEAD),
          infoAccess: certificate.aia
            ?.map((url) => `CA Issuers - URI:${url}`)
            .join('\n'),
          pem: fakeText(certificate),
        },
        isIssuerOf: (subject) =>
          described.get(subject)?.issuer === certificate.name,
      };
      described.set(inspected, certificate);
      return inspected;
    },
  };
}
