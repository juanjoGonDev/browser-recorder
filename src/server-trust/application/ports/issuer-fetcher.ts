/** Fetches one candidate issuer certificate. Never rejects. */
export interface IssuerFetcher {
  /** The response body of a successful fetch within every limit, else null. */
  fetch(url: string, signal: AbortSignal): Promise<Uint8Array | null>;
}
