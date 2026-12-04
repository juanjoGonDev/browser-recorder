import http from 'node:http';
import { certificateFixture } from './mtls-server.ts';

/**
 * The port the committed leaf names in its AIA extension. It is below every
 * ephemeral range, so only a test that binds it on purpose can hold it. Exactly
 * one test file may use this server: tests/e2e/server-trust/aia-chain-completion.test.ts.
 * The adapter integration tests start their own servers on port 0.
 */
export const AIA_PORT = 29_391;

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

/** Serves the intermediate and the impostor as DER; every other path is a 404. */
export function startAiaServer(): Promise<AiaServer> {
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
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(AIA_PORT, '127.0.0.1', () => {
      resolve({
        requests,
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
