import { X509Certificate } from 'node:crypto';
import net from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNodeChainProbe } from '../../../src/server-trust/adapters/node-tls-chain-probe.ts';
import { startTlsEndpoint } from '../../support/tls-endpoint.ts';
import type { TlsEndpoint } from '../../support/tls-endpoint.ts';
import { certificateFixture } from '../../support/mtls-server.ts';

const SHORT_TIMEOUT_MS = 150;
const LONG_TIMEOUT_MS = 3000;
const ABORT_AFTER_MS = 50;
const probe = createNodeChainProbe();
const signal = () => new AbortController().signal;

function names(chain: readonly Uint8Array[]): string[] {
  return chain.map((der) => new X509Certificate(der).subject);
}

describe('src/server-trust/adapters/node-tls-chain-probe.ts', () => {
  let tls13: TlsEndpoint;
  let tls12: TlsEndpoint;
  let withChain: TlsEndpoint;
  let optional: TlsEndpoint;
  const warnings: Error[] = [];
  const onWarning = (warning: Error) => warnings.push(warning);

  beforeAll(async () => {
    process.on('warning', onWarning);
    tls13 = await startTlsEndpoint({
      pfx: 'aia-server.p12',
      passphrase: 'test-aia-server',
      minVersion: 'TLSv1.3',
      isClientAuthRequired: true,
    });
    tls12 = await startTlsEndpoint({
      pfx: 'aia-server.p12',
      passphrase: 'test-aia-server',
      maxVersion: 'TLSv1.2',
      isClientAuthRequired: true,
    });
    withChain = await startTlsEndpoint({
      pfx: 'server.p12',
      passphrase: 'test-server',
    });
    optional = await startTlsEndpoint({
      pfx: 'aia-server.p12',
      passphrase: 'test-aia-server',
    });
  });

  afterAll(async () => {
    process.off('warning', onWarning);
    await Promise.all(
      [tls13, tls12, withChain, optional].map((endpoint) => endpoint.close()),
    );
  });

  it('reads the leaf of a TLS 1.3 server that requires a certificate', async () => {
    const chain = await probe.peerChain(
      `https://127.0.0.1:${String(tls13.port)}`,
      signal(),
    );
    expect(names(chain)).toEqual(['CN=localhost']);
  });

  it('reads the leaf of a TLS 1.2 server through the error path', async () => {
    const chain = await probe.peerChain(
      `https://127.0.0.1:${String(tls12.port)}`,
      signal(),
    );
    expect(names(chain)).toEqual(['CN=localhost']);
  });

  it('reads the whole chain the server sends, leaf first', async () => {
    const chain = await probe.peerChain(
      `https://127.0.0.1:${String(withChain.port)}`,
      signal(),
    );
    expect(names(chain)).toEqual([
      'CN=localhost',
      'CN=Browser Recorder Test CA',
    ]);
    expect(new X509Certificate(chain[1]).fingerprint256).toBe(
      new X509Certificate(certificateFixture('ca.pem')).fingerprint256,
    );
  });

  it('gives nothing for a refused port, without rejecting', async () => {
    const free = await new Promise<number>((resolve) => {
      const server = net.createServer().listen(0, '127.0.0.1', () => {
        const { port } = server.address() as net.AddressInfo;
        server.close(() => {
          resolve(port);
        });
      });
    });
    await expect(
      probe.peerChain(`https://127.0.0.1:${String(free)}`, signal()),
    ).resolves.toEqual([]);
  });

  it('gives nothing for an origin it cannot parse', async () => {
    await expect(probe.peerChain('http://a.test', signal())).resolves.toEqual(
      [],
    );
    await expect(probe.peerChain('garbage', signal())).resolves.toEqual([]);
  });

  it('gives up on a silent socket after its timeout', async () => {
    const sockets: net.Socket[] = [];
    const silent = net.createServer((socket) => sockets.push(socket));
    await new Promise<void>((resolve) =>
      silent.listen(0, '127.0.0.1', resolve),
    );
    const { port } = silent.address() as net.AddressInfo;
    const startedAt = Date.now();
    const chain = await createNodeChainProbe({
      timeoutMs: SHORT_TIMEOUT_MS,
    }).peerChain(`https://127.0.0.1:${String(port)}`, signal());
    expect(chain).toEqual([]);
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(
      SHORT_TIMEOUT_MS - 20,
    );
    await new Promise<void>((resolve) => {
      sockets.forEach((socket) => socket.destroy());
      silent.close(() => {
        resolve();
      });
    });
  });

  it('destroys the socket and gives nothing as soon as the signal aborts, not at the timeout', async () => {
    const closed: Promise<void>[] = [];
    const silent = net.createServer((socket) => {
      socket.resume();
      closed.push(
        new Promise((resolve) =>
          socket.once('close', () => {
            resolve();
          }),
        ),
      );
    });
    await new Promise<void>((resolve) =>
      silent.listen(0, '127.0.0.1', resolve),
    );
    const { port } = silent.address() as net.AddressInfo;
    const controller = new AbortController();
    const slowProbe = createNodeChainProbe({ timeoutMs: LONG_TIMEOUT_MS });
    const startedAt = Date.now();
    const pending = slowProbe.peerChain(
      `https://127.0.0.1:${String(port)}`,
      controller.signal,
    );
    await new Promise((resolve) => setTimeout(resolve, ABORT_AFTER_MS));
    controller.abort();
    await expect(pending).resolves.toEqual([]);
    // The 3 s timeout would also give [], so only a prompt end proves the abort did it.
    expect(Date.now() - startedAt).toBeLessThan(LONG_TIMEOUT_MS / 2);
    expect(closed).toHaveLength(1);
    await closed[0];
    await new Promise<void>((resolve) => {
      silent.close(() => {
        resolve();
      });
    });
  });

  it('gives nothing for a signal that is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      probe.peerChain(
        `https://127.0.0.1:${String(optional.port)}`,
        controller.signal,
      ),
    ).resolves.toEqual([]);
  });

  it('sends no client certificate', async () => {
    await probe.peerChain(
      `https://127.0.0.1:${String(optional.port)}`,
      signal(),
    );
    await probe.peerChain(`https://127.0.0.1:${String(tls13.port)}`, signal());
    expect(optional.clientCertificateCount()).toBe(0);
    expect(tls13.clientCertificateCount()).toBe(0);
  });

  it('sets no server name for an IP host and prints no warning', async () => {
    await probe.peerChain(
      `https://127.0.0.1:${String(optional.port)}`,
      signal(),
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(optional.serverNames).toEqual([]);
    expect(warnings.map((warning) => warning.message)).toEqual([]);
  });

  it('sets the server name for a DNS host', async () => {
    await probe.peerChain(
      `https://localhost:${String(optional.port)}`,
      signal(),
    );
    expect(optional.serverNames).toEqual(['localhost']);
  });
});
