/** Reads the certificate chain a server presents. Never rejects. */
export interface ChainProbe {
  /** DER certificates, the server leaf first; empty when nothing was readable. */
  peerChain(
    origin: string,
    signal: AbortSignal,
  ): Promise<readonly Uint8Array[]>;
}
