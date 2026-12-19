import tls from 'node:tls';
import type { TLSSocket } from 'node:tls';
import type { ChainProbe } from '../application/ports/chain-probe.ts';
import { probeTarget, type ProbeTarget } from '../domain/probe-target.ts';
import { PROBE_TIMEOUT_MS } from '../domain/trust-limits.ts';

export interface ChainProbeOptions {
  readonly timeoutMs?: number;
}

/** What Node returns for a peer certificate: an empty object or null when there is none. */
interface PeerLink {
  readonly raw?: Uint8Array;
  readonly fingerprint256?: string;
  readonly issuerCertificate?: PeerLink;
}

/**
 * The chain the server presented, leaf first, as DER. It follows the issuer
 * links until a certificate repeats (a self-signed root points at itself).
 */
function readChain(socket: TLSSocket): Uint8Array[] {
  const chain: Uint8Array[] = [];
  const seen = new Set<string>();
  let current = socket.getPeerCertificate(true) as unknown as PeerLink | null;
  while (current?.raw !== undefined && current.fingerprint256 !== undefined) {
    if (seen.has(current.fingerprint256)) break;
    seen.add(current.fingerprint256);
    chain.push(current.raw);
    current = current.issuerCertificate ?? null;
  }
  return chain;
}

function connect(target: ProbeTarget): TLSSocket {
  // Verification is off for this probe only: it sends no certificate and no
  // data, and what it reads is only used to decide what to fetch.
  return tls.connect({
    host: target.host,
    port: target.port,
    rejectUnauthorized: false,
    ...(target.servername === null ? {} : { servername: target.servername }),
  });
}

function probeSocket(
  target: ProbeTarget,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<Uint8Array[]> {
  return new Promise((resolve) => {
    const socket = connect(target);
    let isDone = false;
    const finish = (read: () => Uint8Array[]): void => {
      if (isDone) return;
      isDone = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', giveUp);
      const chain = read();
      socket.destroy();
      resolve(chain);
    };
    const giveUp = (): void => {
      finish(() => []);
    };
    const timer = setTimeout(giveUp, timeoutMs);
    signal.addEventListener('abort', giveUp, { once: true });
    socket.once('secureConnect', () => {
      finish(() => readChain(socket));
    });
    // TLS 1.2 rejects a missing client certificate with an error and Node may
    // close the handle soon after: the chain is read right here, synchronously.
    socket.on('error', () => {
      finish(() => readChain(socket));
    });
    socket.once('close', giveUp);
  });
}

export function createNodeChainProbe(
  options: ChainProbeOptions = {},
): ChainProbe {
  const timeoutMs = options.timeoutMs ?? PROBE_TIMEOUT_MS;
  return {
    peerChain(origin, signal) {
      const target = probeTarget(origin);
      if (target === null || signal.aborted) return Promise.resolve([]);
      return probeSocket(target, signal, timeoutMs);
    },
  };
}
