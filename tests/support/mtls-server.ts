import { readFileSync } from 'node:fs';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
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
      const peer = (request.socket as TLSSocket).getPeerCertificate();
      accepted.push(String(peer.subject.CN));
      response.setHeader('content-type', 'text/html');
      response.end(PAGE);
    },
  );
  return listen(server, accepted);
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
