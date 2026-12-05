import tls from 'node:tls';
import type { AddressInfo } from 'node:net';
import type { SecureVersion } from 'node:tls';
import { certificateFixture } from './mtls-server.ts';

export interface TlsEndpointOptions {
  readonly pfx: string;
  readonly passphrase: string;
  readonly minVersion?: SecureVersion;
  readonly maxVersion?: SecureVersion;
  /** Asks for a client certificate and refuses a client that sends none. */
  readonly isClientAuthRequired?: boolean;
}

export interface TlsEndpoint {
  readonly port: number;
  /** Server names the clients sent in their hello (undefined entries are skipped). */
  readonly serverNames: string[];
  /** How many of the clients that finished a handshake presented a certificate. */
  readonly clientCertificateCount: () => number;
  close(): Promise<void>;
}

/** A TLS server for the probe tests, listening on 127.0.0.1 and port 0. */
export function startTlsEndpoint(
  options: TlsEndpointOptions,
): Promise<TlsEndpoint> {
  const serverNames: string[] = [];
  let presented = 0;
  const isRequired = options.isClientAuthRequired ?? false;
  const server = tls.createServer(
    {
      pfx: certificateFixture(options.pfx),
      passphrase: options.passphrase,
      requestCert: true,
      rejectUnauthorized: isRequired,
      ...(options.minVersion === undefined
        ? {}
        : { minVersion: options.minVersion }),
      ...(options.maxVersion === undefined
        ? {}
        : { maxVersion: options.maxVersion }),
      // eslint-disable-next-line @typescript-eslint/naming-convention -- Node's option name
      SNICallback: (name, done) => {
        serverNames.push(name);
        done(null, undefined);
      },
    },
    (socket) => {
      if (Object.keys(socket.getPeerCertificate()).length > 0) presented += 1;
      socket.end();
    },
  );
  server.on('tlsClientError', () => undefined);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        port: (server.address() as AddressInfo).port,
        serverNames,
        clientCertificateCount: () => presented,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => {
              done();
            });
          }),
      });
    });
  });
}
