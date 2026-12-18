import tls from 'node:tls';
import type { TrustStore } from '../application/ports/trust-store.ts';

/** Node's CA lists. The default list is per thread. */
export function createNodeTrustStore(): TrustStore {
  return {
    defaults: () => tls.getCACertificates('default'),
    system: () => tls.getCACertificates('system'),
    replaceDefaults: (pems) => {
      tls.setDefaultCACertificates([...pems]);
    },
  };
}
