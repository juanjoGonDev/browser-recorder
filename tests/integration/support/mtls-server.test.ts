import tls from 'node:tls';
import { afterEach, describe, expect, it } from 'vitest';

import {
  certificateFixture,
  startMtlsServer,
} from '../../support/mtls-server.ts';
import type { TestTlsServer } from '../../support/mtls-server.ts';

const CLIENT_COMMON_NAME = 'BROWSER RECORDER TEST - 00000000T';

/** Listening TCP sockets of this process. */
function tcpListeners(): number {
  return process
    .getActiveResourcesInfo()
    .filter((resource) => resource === 'TCPServerWrap').length;
}

function connect(server: TestTlsServer, options: tls.ConnectionOptions) {
  const { hostname, port } = new URL(server.origin);
  return tls.connect({
    host: hostname,
    port: Number(port),
    ca: certificateFixture('ca.pem'),
    maxVersion: 'TLSv1.2',
    ...options,
  });
}

/** The error a TLS 1.2 client without a certificate ends with. */
function refusalOf(server: TestTlsServer): Promise<string> {
  return new Promise((resolve) => {
    const socket = connect(server, {});
    socket.once('secureConnect', () => {
      resolve('connected');
    });
    socket.once('error', (error: NodeJS.ErrnoException) => {
      resolve(error.code ?? error.message);
    });
  });
}

/** The body a client with the test certificate gets for `/`. */
function pageWithCertificate(server: TestTlsServer): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(server, {
      pfx: certificateFixture('client-modern.p12'),
      passphrase: 'test-modern',
    });
    const chunks: Buffer[] = [];
    socket.once('secureConnect', () => {
      socket.write(
        'GET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n',
      );
    });
    socket.on('data', (chunk: Buffer) => chunks.push(chunk));
    socket.once('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    socket.once('error', reject);
  });
}

describe('tests/support/mtls-server.ts', () => {
  const started: TestTlsServer[] = [];
  afterEach(async () => {
    await Promise.all(started.splice(0).map((server) => server.close()));
  });

  /**
   * A server that refuses a client certificate closes abortively, and the
   * bytes the client already sent make its kernel answer with a reset. Windows
   * flushes data a socket has not read yet when a reset arrives, so a TCP hop
   * between the front and the TLS server can lose the refusal's alert there.
   */
  it('lingers through one listener: the TLS server has no TCP connection of its own', async () => {
    const before = tcpListeners();

    started.push(
      await startMtlsServer({
        maxVersion: 'TLSv1.2',
        shouldLingerOnClose: true,
      }),
    );

    expect(tcpListeners() - before).toBe(1);
  });

  it('delivers the refusal of a missing certificate through the lingering front', async () => {
    const server = await startMtlsServer({
      maxVersion: 'TLSv1.2',
      shouldLingerOnClose: true,
    });
    started.push(server);

    expect(await refusalOf(server)).toMatch(/ALERT_HANDSHAKE_FAILURE$/u);
    expect(server.tlsClientErrors).toEqual([
      'ERR_SSL_PEER_DID_NOT_RETURN_A_CERTIFICATE',
    ]);
  });

  it('serves a client certificate through the lingering front and logs its name', async () => {
    const server = await startMtlsServer({ shouldLingerOnClose: true });
    started.push(server);

    expect(await pageWithCertificate(server)).toContain('<p>hello</p>');
    expect(server.accepted).toEqual([CLIENT_COMMON_NAME]);
  });
});
