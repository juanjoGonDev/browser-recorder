import { X509Certificate } from 'node:crypto';
import tls from 'node:tls';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServerTrust } from '../../../src/composition/server-trust-wiring.ts';
import { startTlsEndpoint } from '../../support/tls-endpoint.ts';
import type { TlsEndpoint } from '../../support/tls-endpoint.ts';

const fingerprints = (pems: readonly string[]): Set<string> =>
  new Set(pems.map((pem) => new X509Certificate(pem).fingerprint256));

/** The certificate the server presents, read without verifying it. */
function presentedCertificate(port: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      { host: '127.0.0.1', port, rejectUnauthorized: false },
      () => {
        const { raw } = socket.getPeerCertificate();
        socket.destroy();
        resolve(raw);
      },
    );
    socket.on('error', reject);
  });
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
    const before = fingerprints(tls.getCACertificates('default'));
    const leaf = new X509Certificate(await presentedCertificate(endpoint.port));
    expect(leaf.checkIssued(leaf)).toBe(true);
    expect(before.has(leaf.fingerprint256)).toBe(false);

    const extra = await createServerTrust().complete([
      `https://127.0.0.1:${String(endpoint.port)}`,
    ]);

    expect(extra).toEqual([]);
    expect(fingerprints(tls.getCACertificates('default'))).toEqual(before);
  });
});
