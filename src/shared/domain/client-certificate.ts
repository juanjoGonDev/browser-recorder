/** The Node flag that loads the OpenSSL legacy provider (RC2/3DES PKCS#12 files). */
export const OPENSSL_LEGACY_PROVIDER_FLAG = '--openssl-legacy-provider';

/**
 * The decrypted certificate handed to a browser launch. It lives in memory and
 * on a child's stdin only: never in argv, env, files or messages.
 */
export interface ClientCertificateHandoff {
  readonly label: string;
  readonly pfxBase64: string;
  readonly passphrase: string;
  readonly origins: readonly string[];
  /** PEM intermediates that complete the servers' chains; public data, may be empty. */
  readonly extraCaCertificates: readonly string[];
}
