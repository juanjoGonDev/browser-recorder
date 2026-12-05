import http from 'node:http';
import { certificateFixture } from './mtls-server.ts';

/**
 * The port the committed leaf names in its AIA extension, so it cannot be an
 * ephemeral one. Exactly one test file uses this server:
 * tests/e2e/server-trust/aia-chain-completion.test.ts. The adapter integration
 * tests start their own servers on port 0. Another checkout or agent running
 * that file at the same time holds the port, so the bind waits for it to be
 * free, within the e2e hook timeout, and then fails naming the cause.
 */
export const AIA_PORT = 29_391;
const BIND_WAIT_MS = 60_000;
const BIND_RETRY_MS = 100;

export interface AiaServerOptions {
  readonly port?: number;
  /** How long the bind waits for a port that another process holds. */
  readonly waitMs?: number;
}

export interface RecordedAiaRequest {
  readonly url: string;
  readonly headers: http.IncomingHttpHeaders;
}

export interface AiaServer {
  readonly requests: RecordedAiaRequest[];
  close(): Promise<void>;
}

const ROUTES: Readonly<Partial<Record<string, string>>> = {
  '/intermediate.cer': 'aia-intermediate.cer',
  '/impostor.cer': 'aia-impostor.cer',
};

const isAddressInUse = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException).code === 'EADDRINUSE';

function listenOnce(server: http.Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error): void => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = (): void => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

async function listen(server: http.Server, port: number, waitMs: number) {
  const until = Date.now() + waitMs;
  for (;;) {
    try {
      await listenOnce(server, port);
      return;
    } catch (error) {
      if (!isAddressInUse(error)) throw error;
      if (Date.now() >= until)
        throw new Error(
          `The AIA test server's port ${String(port)} is held by another process: ` +
            'the committed leaf names it, so two runs of ' +
            'tests/e2e/server-trust/aia-chain-completion.test.ts cannot overlap ' +
            '(another checkout or agent on this machine?).',
          { cause: error },
        );
      await new Promise((resolve) => setTimeout(resolve, BIND_RETRY_MS));
    }
  }
}

/** Serves the intermediate and the impostor as DER; every other path is a 404. */
export async function startAiaServer(
  options: AiaServerOptions = {},
): Promise<AiaServer> {
  const requests: RecordedAiaRequest[] = [];
  const server = http.createServer((request, response) => {
    const url = request.url ?? '/';
    requests.push({ url, headers: request.headers });
    const fixture = ROUTES[url];
    if (fixture === undefined) {
      response.writeHead(404).end();
      return;
    }
    response.setHeader('content-type', 'application/pkix-cert');
    response.end(certificateFixture(fixture));
  });
  await listen(
    server,
    options.port ?? AIA_PORT,
    options.waitMs ?? BIND_WAIT_MS,
  );
  return {
    requests,
    close: () =>
      new Promise<void>((done) => {
        server.close(() => {
          done();
        });
        server.closeAllConnections();
      }),
  };
}
