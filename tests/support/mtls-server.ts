import { readFileSync } from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import type { AddressInfo, Socket } from 'node:net';
import path from 'node:path';
import { Duplex } from 'node:stream';
import { TLSSocket, type SecureVersion } from 'node:tls';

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

function recordTlsClientErrors(server: https.Server): string[] {
  const tlsClientErrors: string[] = [];
  server.on('tlsClientError', (error) => {
    tlsClientErrors.push(
      (error as NodeJS.ErrnoException).code ?? error.message,
    );
  });
  return tlsClientErrors;
}

/** Listens on a free local port and gives the https origin of it. */
function listenLocally(server: net.Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve(`https://127.0.0.1:${String(port)}`);
    });
  });
}

async function listen(
  server: https.Server,
  accepted: string[],
): Promise<TestTlsServer> {
  const tlsClientErrors = recordTlsClientErrors(server);
  return {
    origin: await listenLocally(server),
    accepted,
    tlsClientErrors,
    close: () =>
      new Promise<void>((done) => {
        server.close(() => {
          done();
        });
        server.closeAllConnections();
      }),
  };
}

const PAGE = '<!doctype html><title>mtls</title><p>hello</p>';

/** How long a connection the server closed keeps reading what the client still sends. */
const LINGER_MS = 2000;

/**
 * The TLS server's end of one client connection, kept in memory: what the
 * server writes goes to the client, and once the server closes, the client
 * gets the alert while its late bytes are read and dropped.
 */
function lingeringEnd(client: Socket): Duplex {
  let isServerDone = false;
  const linger = (): void => {
    if (isServerDone) return;
    isServerDone = true;
    setTimeout(() => client.destroy(), LINGER_MS).unref();
  };
  const end = new Duplex({
    read: () => undefined,
    write: (chunk: Buffer, _encoding, callback) => {
      client.write(chunk);
      callback();
    },
    final: (callback) => {
      linger();
      callback();
    },
    destroy: (error, callback) => {
      linger();
      callback(error);
    },
  });
  client.on('data', (chunk) => {
    if (!isServerDone) end.push(chunk);
  });
  client.on('end', () => end.push(null));
  client.on('error', () => end.destroy());
  client.on('close', () => end.destroy());
  return end;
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
 * Serves `server` through a TCP front that closes like a real web server
 * (a "lingering close"). Chromium sends its request right after its own
 * Finished (TLS 1.2 False Start, and TLS 1.3), so those bytes reach a server
 * that already refused the missing client certificate and closed. Its kernel
 * then answers with a reset, Chromium's write fails, and it reports a socket
 * error (seen on Linux CI) instead of reading the client-auth alert. Through
 * the front the alert arrives and the late bytes are dropped. The front sends
 * no FIN of its own: one that overtakes Chromium's request write made it
 * report net::ERR_SOCKET_NOT_CONNECTED in 6 of 32 loaded Linux runs, and none
 * of 32 without it. The connection ends when Chromium closes it or after the
 * linger.
 *
 * The TLS server runs on an in-memory end of each connection, never on a TCP
 * connection of its own: its abortive close would reset that hop too, and
 * Windows flushes the bytes a socket has not read yet when a reset arrives,
 * so the alert was lost there and Chromium saw net::ERR_EMPTY_RESPONSE.
 */
async function serveLingering(
  server: https.Server,
  accepted: string[],
): Promise<TestTlsServer> {
  const tlsClientErrors = recordTlsClientErrors(server);
  const clients = new Set<Socket>();
  const front = net.createServer((client) => {
    clients.add(client);
    client.once('close', () => clients.delete(client));
    server.emit('connection', lingeringEnd(client));
  });
  return {
    origin: await listenLocally(front),
    accepted,
    tlsClientErrors,
    close: () => closeFront(front, clients),
  };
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
  /** Serves through a front that closes like a real server (see `serveLingering`). */
  readonly shouldLingerOnClose?: boolean;
}

/** A mutual-TLS server that logs the common name of every client certificate it accepts. */
export function startMtlsServer(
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
      if (!(request.socket instanceof TLSSocket)) {
        throw new Error('Expected a TLS socket for an mTLS request');
      }
      const peer = request.socket.getPeerCertificate();
      accepted.push(String(peer.subject.CN));
      response.setHeader('content-type', 'text/html');
      response.end(PAGE);
    },
  );
  return options.shouldLingerOnClose === true
    ? serveLingering(server, accepted)
    : listen(server, accepted);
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
