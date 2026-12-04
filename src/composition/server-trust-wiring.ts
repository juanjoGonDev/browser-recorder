import { createNodeIssuerFetcher } from '../server-trust/adapters/node-http-issuer-fetcher.ts';
import { createNodeChainProbe } from '../server-trust/adapters/node-tls-chain-probe.ts';
import { createNodeTrustStore } from '../server-trust/adapters/node-tls-trust-store.ts';
import { createNodeCertificateInspector } from '../server-trust/adapters/node-x509-certificate-inspector.ts';
import {
  completeServerChains,
  type ChainCompletionDeps,
} from '../server-trust/application/complete-server-chains.ts';
import { trustExtraCertificates } from '../server-trust/application/trust-extra-certificates.ts';
import type { TrustStore } from '../server-trust/application/ports/trust-store.ts';

/**
 * Completes server chains and applies them to Node's CA list. Properties, not
 * methods, so they can be passed around unbound.
 */
export interface ServerTrust {
  /** PEM intermediates that complete the chain of every origin; never rejects. */
  readonly complete: (origins: readonly string[]) => Promise<readonly string[]>;
  /** Makes the default CA list default + system + extra; returns an idempotent restore. */
  readonly trust: (extra: readonly string[]) => () => void;
}

/** The Node adapters, replaceable in tests. */
export interface ServerTrustAdapters {
  readonly probe: ChainCompletionDeps['probe'];
  readonly fetcher: ChainCompletionDeps['fetcher'];
  readonly inspector: ChainCompletionDeps['inspector'];
  readonly store: TrustStore;
}

const doNothing = (): void => undefined;

/**
 * A completion that fails, even by throwing before it returns a promise,
 * counts as "nothing to add": the launch always goes on.
 */
export async function completeQuietly(
  complete: ServerTrust['complete'],
  origins: readonly string[],
): Promise<readonly string[]> {
  try {
    return await complete(origins);
  } catch {
    return [];
  }
}

/** Builds no work: no CA store is read until a certificate launch calls it. */
export function createServerTrust(
  adapters: Partial<ServerTrustAdapters> = {},
): ServerTrust {
  const adapt = (): ServerTrustAdapters => ({
    probe: adapters.probe ?? createNodeChainProbe(),
    fetcher: adapters.fetcher ?? createNodeIssuerFetcher(),
    inspector: adapters.inspector ?? createNodeCertificateInspector(),
    store: adapters.store ?? createNodeTrustStore(),
  });
  return {
    complete: (origins) =>
      completeQuietly(
        (list) =>
          completeServerChains({ ...adapt(), now: () => new Date() }, list),
        origins,
      ),
    trust: (extra) => {
      try {
        return trustExtraCertificates(adapt().store, extra);
      } catch {
        return doNothing;
      }
    },
  };
}
