import { caIssuersUrls } from '../domain/ca-issuers.ts';
import { isUsableIssuer } from '../domain/certificate-facts.ts';
import { MAX_ISSUER_HOPS } from '../domain/trust-limits.ts';
import type {
  CertificateInspector,
  InspectedCertificate,
} from './ports/certificate-inspector.ts';
import type { IssuerFetcher } from './ports/issuer-fetcher.ts';

export interface WalkDeps {
  readonly fetcher: IssuerFetcher;
  readonly inspector: CertificateInspector;
  /** The default and system roots, already inspected. */
  readonly trusted: readonly InspectedCertificate[];
  readonly now: Date;
}

function isTrusted(
  trusted: readonly InspectedCertificate[],
  certificate: InspectedCertificate,
): boolean {
  const fingerprint = certificate.facts.fingerprint256;
  return trusted.some(
    (root) =>
      root.facts.fingerprint256 === fingerprint || root.isIssuerOf(certificate),
  );
}

/** The first response that is a usable CA and really issued `subject`. */
async function fetchIssuer(
  deps: WalkDeps,
  subject: InspectedCertificate,
  signal: AbortSignal,
): Promise<InspectedCertificate | null> {
  for (const url of caIssuersUrls(subject.facts.infoAccess)) {
    if (signal.aborted) return null;
    const body = await deps.fetcher.fetch(url, signal);
    const issuer = body === null ? null : deps.inspector.inspect(body);
    if (
      issuer !== null &&
      isUsableIssuer(issuer.facts, deps.now) &&
      issuer.isIssuerOf(subject)
    ) {
      return issuer;
    }
  }
  return null;
}

/**
 * Follows the AIA links of the last probed certificate. The fetched PEMs are
 * returned only when the walk ends at a trusted certificate; otherwise none.
 */
export async function walkIssuerChain(
  deps: WalkDeps,
  probed: readonly InspectedCertificate[],
  signal: AbortSignal,
): Promise<readonly string[]> {
  const seen = new Set(probed.map((c) => c.facts.fingerprint256));
  const fetched: string[] = [];
  let current = probed.at(-1);
  for (let hop = 0; current !== undefined; hop += 1) {
    if (isTrusted(deps.trusted, current)) return fetched;
    if (hop === MAX_ISSUER_HOPS) return [];
    const issuer = await fetchIssuer(deps, current, signal);
    if (issuer === null || seen.has(issuer.facts.fingerprint256)) return [];
    seen.add(issuer.facts.fingerprint256);
    fetched.push(issuer.facts.pem);
    current = issuer;
  }
  return [];
}
