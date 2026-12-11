import { createSecureContext } from 'node:tls';
import type { TlsLoadCheck } from '../application/ports/tls-load-check.ts';

/**
 * Loads the certificate into a secure context. The inspector already opened
 * this certificate with the legacy provider enabled, so a failure here in the
 * app's own process means the provider is missing, whatever the OpenSSL text.
 */
export function createNodeTlsLoadCheck(): TlsLoadCheck {
  return {
    check(pfxBase64, passphrase) {
      try {
        createSecureContext({
          pfx: Buffer.from(pfxBase64, 'base64'),
          passphrase,
        });
        return null;
      } catch {
        return { kind: 'legacy-provider-unavailable' };
      }
    },
  };
}
