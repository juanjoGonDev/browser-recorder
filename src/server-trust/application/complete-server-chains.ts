import {
  collectExtraCertificates,
  trustedUnion,
} from '../domain/extra-certificates.ts';
import { COMPLETION_DEADLINE_MS } from '../domain/trust-limits.ts';
import type { ChainProbe } from './ports/chain-probe.ts';
import type {
  CertificateInspector,
  InspectedCertificate,
} from './ports/certificate-inspector.ts';
import type { IssuerFetcher } from './ports/issuer-fetcher.ts';
import type { TrustStore } from './ports/trust-store.ts';
import { walkIssuerChain, type WalkDeps } from './walk-issuer-chain.ts';

export interface ChainCompletionDeps {
  readonly probe: ChainProbe;
  readonly fetcher: IssuerFetcher;
  readonly inspector: CertificateInspector;
  readonly store: Pick<TrustStore, 'defaults' | 'system'>;
  readonly now: () => Date;
}

type Chain = readonly string[];

function systemOrEmpty(store: ChainCompletionDeps['store']): Chain {
  try {
    return store.system();
  } catch {
    return [];
  }
}

function inspectAll(
  inspector: CertificateInspector,
  encoded: readonly (Uint8Array | string)[],
): InspectedCertificate[] {
  return encoded.flatMap((item) => inspector.inspect(item) ?? []);
}

interface OriginContext {
  readonly deps: ChainCompletionDeps;
  readonly walk: WalkDeps;
}

async function completeOrigin(
  { deps, walk }: OriginContext,
  origin: string,
  signal: AbortSignal,
): Promise<Chain> {
  try {
    const der = await deps.probe.peerChain(origin, signal);
    const probed = inspectAll(deps.inspector, der);
    if (probed.length === 0 || probed.length !== der.length) return [];
    return await walkIssuerChain(walk, probed, signal);
  } catch {
    return [];
  }
}

/** Resolves when every origin is done or the deadline aborted the rest. */
async function runUntilDeadline(
  tasks: readonly ((signal: AbortSignal) => Promise<Chain>)[],
): Promise<Chain[]> {
  const controller = new AbortController();
  const finished: (Chain | undefined)[] = tasks.map(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve();
    }, COMPLETION_DEADLINE_MS);
  });
  const all = Promise.all(
    tasks.map(async (task, index) => {
      finished[index] = await task(controller.signal);
    }),
  );
  await Promise.race([all, deadline]);
  clearTimeout(timer);
  controller.abort();
  return finished.filter((chain): chain is Chain => chain !== undefined);
}

/**
 * The PEM intermediates that complete the chain of every origin. Never
 * rejects: any failure leaves that origin with no certificates.
 */
export async function completeServerChains(
  deps: ChainCompletionDeps,
  origins: readonly string[],
): Promise<Chain> {
  if (origins.length === 0) return [];
  try {
    const roots = trustedUnion(
      deps.store.defaults(),
      systemOrEmpty(deps.store),
    );
    const context: OriginContext = {
      deps,
      walk: {
        fetcher: deps.fetcher,
        inspector: deps.inspector,
        trusted: inspectAll(deps.inspector, roots),
        now: deps.now(),
      },
    };
    const chains = await runUntilDeadline(
      origins.map(
        (origin) => (signal: AbortSignal) =>
          completeOrigin(context, origin, signal),
      ),
    );
    return collectExtraCertificates(chains);
  } catch {
    return [];
  }
}
