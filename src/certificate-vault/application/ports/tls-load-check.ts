import type { VaultFailureDetail } from '../../domain/vault-errors.ts';

/**
 * Whether THIS process can load the certificate into a TLS context, which is
 * what an in-process browser launch needs (legacy encryption needs the
 * OpenSSL legacy provider).
 */
export interface TlsLoadCheck {
  /** `null` means loadable; otherwise the typed failure to report. */
  check(pfxBase64: string, passphrase: string): VaultFailureDetail | null;
}
