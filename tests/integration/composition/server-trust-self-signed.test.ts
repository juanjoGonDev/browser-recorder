import { X509Certificate } from 'node:crypto';
import tls from 'node:tls';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServerTrust } from '../../../src/composition/server-trust-wiring.ts';
import { createNodeChainProbe } from '../../../src/server-trust/adapters/node-tls-chain-probe.ts';
import { startTlsEndpoint } from '../../support/tls-endpoint.ts';
import type { TlsEndpoint } from '../../support/tls-endpoint.ts';

const fingerprints = (pems: readonly string[]): Set<string> =>
  new Set(pems.map((pem) => new X509Certificate(pem).fingerprint256));

/** The leaf the server presents, read by the production probe. */
async function presentedCertificate(origin: string): Promise<Uint8Array> {
  const chain = await createNodeChainProbe().peerChain(
    origin,
    new AbortController().signal,
  );
  const leaf = chain.at(0);
  if (leaf === undefined) throw new Error(`${origin} presented no certificate`);
  return leaf;
}

describe('src/composition/server-trust-wiring.ts (self-signed server)', () => {
  let endpoint: TlsEndpoint;

  beforeAll(async () => {
    endpoint = await startTlsEndpoint({
      pfx: 'selfsigned-server.p12',
      passphrase: 'test-selfsigned',
    });
  });

  afterAll(async () => {
    await endpoint.close();
  });

  it('adds nothing for a self-signed untrusted leaf and leaves the CA list as it was', async () => {
    const origin = `https://127.0.0.1:${String(endpoint.port)}`;
    const before = fingerprints(tls.getCACertificates('default'));
    const leaf = new X509Certificate(await presentedCertificate(origin));
    expect(leaf.checkIssued(leaf)).toBe(true);
    expect(before.has(leaf.fingerprint256)).toBe(false);

    const extra = await createServerTrust().complete([origin]);

    expect(extra).toEqual([]);
    expect(fingerprints(tls.getCACertificates('default'))).toEqual(before);
  });
});
