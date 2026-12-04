import { readFileSync } from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import type { AddressInfo, Socket } from 'node:net';
import path from 'node:path';
import type { SecureVersion, TLSSocket } from 'node:tls';

export const CERTIFICATE_FIXTURES = path.resolve(
  import.meta.dirname,
  '../fixtures/certificates',
);

export interface TestTlsServer {
  readonly origin: string;
  /** Common names of the client certificates the server accepted. */
  readonly accepted: string[];
  /** Error codes of the TLS handshakes the server refused (for example a missing client certificate). */
  readonly tlsClientErrors: string[];
  close(): Promise<void>;
}

export function certificateFixture(name: string): Buffer {
  return readFileSync(path.join(CERTIFICATE_FIXTURES, name));
}

function listen(
  server: https.Server,
  accepted: string[],
): Promise<TestTlsServer> {
  const tlsClientErrors: string[] = [];
  server.on('tlsClientError', (error) => {
    tlsClientErrors.push(
      (error as NodeJS.ErrnoException).code ?? error.message,
    );
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        origin: `https://127.0.0.1:${String(port)}`,
        accepted,
        tlsClientErrors,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => {
              done();
            });
            server.closeAllConnections();
          }),
      });
    });
  });
}

const PAGE = '<!doctype html><title>mtls</title><p>hello</p>';

/** How long a connection the server closed keeps reading what the client still sends. */
const LINGER_MS = 2000;

interface LingeringFront {
  readonly port: number;
  close(): Promise<void>;
}

/** Relays one connection; once the server side ends, the client's late bytes are read and dropped. */
function relay(client: Socket, upstream: Socket): void {
  let isUpstreamDone = false;
  const linger = (): void => {
    if (isUpstreamDone) return;
    isUpstreamDone = true;
    client.end();
    setTimeout(() => client.destroy(), LINGER_MS).unref();
  };
  client.on('data', (chunk) => {
    if (!isUpstreamDone) upstream.write(chunk);
  });
  client.on('error', () => upstream.destroy());
  client.on('close', () => upstream.destroy());
  upstream.on('data', (chunk) => client.write(chunk));
  upstream.on('end', linger);
  upstream.on('error', linger);
}

function closeFront(front: net.Server, clients: Set<Socket>): Promise<void> {
  return new Promise((done) => {
    front.close(() => {
      done();
    });
    for (const client of clients) client.destroy();
  });
}

/**
 * A TCP front for the server on `port` that closes like a real web server
 * (a "lingering close"). Chromium sends its request right after its own
 * Finished (TLS 1.2 False Start, and TLS 1.3), so those bytes reach a server
 * that already refused the missing client certificate and closed. Its kernel
 * then answers with a reset, Chromium's write fails, and it reports a socket
 * error (seen on Linux CI) instead of reading the client-auth alert. Through
 * the front the alert arrives with a clean FIN and the late bytes are dropped.
 */
function startLingeringFront(port: number): Promise<LingeringFront> {
  const clients = new Set<Socket>();
  const front = net.createServer((client) => {
    clients.add(client);
    client.once('close', () => clients.delete(client));
    relay(client, net.connect(port, '127.0.0.1'));
  });
  return new Promise((resolve) => {
    front.listen(0, '127.0.0.1', () => {
      resolve({
        port: (front.address() as AddressInfo).port,
        close: () => closeFront(front, clients),
      });
    });
  });
}

export interface MtlsServerOptions {
  /** The server's own certificate bundle; defaults to `server.p12` (leaf and CA). */
  readonly server?: { readonly file: string; readonly passphrase: string };
  /**
   * Highest TLS version the server negotiates. TLS 1.3 reports a missing client
   * certificate after the client finished its handshake, so a request already in
   * flight can end in a connection reset instead of the client-auth alert; TLS 1.2
   * rejects it inside the handshake.
   */
  readonly maxVersion?: SecureVersion;
  /** Serves through a front that closes like a real server (see `startLingeringFront`). */
  readonly shouldLingerOnClose?: boolean;
}

/** A mutual-TLS server that logs the common name of every client certificate it accepts. */
export async function startMtlsServer(
  options: MtlsServerOptions = {},
): Promise<TestTlsServer> {
  const accepted: string[] = [];
  const server = https.createServer(
    {
      pfx: certificateFixture(options.server?.file ?? 'server.p12'),
      passphrase: options.server?.passphrase ?? 'test-server',
      ca: certificateFixture('ca.pem'),
      requestCert: true,
      rejectUnauthorized: true,
      ...(options.maxVersion === undefined
        ? {}
        : { maxVersion: options.maxVersion }),
    },
    (request, response) => {
      const peer = (request.socket as TLSSocket).getPeerCertificate();
      accepted.push(String(peer.subject.CN));
      response.setHeader('content-type', 'text/html');
      response.end(PAGE);
    },
  );
  const direct = await listen(server, accepted);
  if (options.shouldLingerOnClose !== true) return direct;
  const front = await startLingeringFront(Number(new URL(direct.origin).port));
  return {
    ...direct,
    origin: `https://127.0.0.1:${String(front.port)}`,
    close: async () => {
      await front.close();
      await direct.close();
    },
  };
}

/**
 * The same server certificate without client authentication: the control case.
 * `pages` maps a path to the HTML served there; any other path gets a blank page.
 */
export function startPlainTlsServer(
  pages: Readonly<Record<string, string>> = {},
): Promise<TestTlsServer> {
  const server = https.createServer(
    {
      pfx: certificateFixture('server.p12'),
      passphrase: 'test-server',
    },
    (request, response) => {
      response.setHeader('content-type', 'text/html');
      response.end(pages[request.url ?? '/'] ?? PAGE);
    },
  );
  return listen(server, []);
}
