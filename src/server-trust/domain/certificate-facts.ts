/** What the walk needs to know about a certificate, read by an adapter. */
export interface CertificateFacts {
  readonly fingerprint256: string;
  readonly isCa: boolean;
  readonly validFrom: Date;
  readonly validTo: Date;
  readonly infoAccess: string | undefined;
  readonly pem: string;
}

/** A fetched issuer must be a CA and inside its validity window (inclusive). */
export function isUsableIssuer(facts: CertificateFacts, now: Date): boolean {
  const time = now.getTime();
  return (
    facts.isCa &&
    facts.validFrom.getTime() <= time &&
    time <= facts.validTo.getTime()
  );
}
