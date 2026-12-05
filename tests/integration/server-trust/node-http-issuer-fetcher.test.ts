import { X509Certificate } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNodeIssuerFetcher } from '../../../src/server-trust/adapters/node-http-issuer-fetcher.ts';
import { MAX_ISSUER_BYTES } from '../../../src/server-trust/domain/trust-limits.ts';
import { certificateFixture } from '../../support/mtls-server.ts';

const DER = certificateFixture('aia-intermediate.cer');
const SHORT_TIMEOUT_MS = 200;
const signal = () => new AbortController().signal;

interface Seen {
  readonly path: string;
  readonly headers: http.IncomingHttpHeaders;
}

describe('src/server-trust/adapters/node-http-issuer-fetcher.ts', () => {
  let server: http.Server;
  let secure: https.Server;
  let bystander: http.Server;
  let base = '';
  let secureBase = '';
  let bystanderOrigin = '';
  const bystanderSeen: Seen[] = [];
  const seen: Seen[] = [];
  const streamClosed: string[] = [];

  const redirectTo = (location: string) => (response: http.ServerResponse) => {
    response.writeHead(302, { location }).end();
  };
  const handlerTable: Readonly<
    Record<string, (response: http.ServerResponse) => void>
  > = {
    '/der': (response) => {
      response.setHeader('set-cookie', 'session=1');
      response.end(DER);
    },
    '/pem': (response) => {
      response.end(new X509Certificate(DER).toString());
    },
    '/404': (response) => {
      response.writeHead(404).end(DER);
    },
    '/to-ftp': redirectTo('ftp://ca.test/i.cer'),
    '/to-file': redirectTo('file:///etc/passwd'),
    '/to-credentials': (response) => {
      redirectTo(`http://u:p@${bystanderOrigin}/target`)(response);
    },
    '/to-user-only': (response) => {
      redirectTo(`http://u@${bystanderOrigin}/target`)(response);
    },
    '/to-ftp-bystander': (response) => {
      redirectTo(`ftp://${bystanderOrigin}/target`)(response);
    },
    '/to-clean': (response) => {
      redirectTo(`http://${bystanderOrigin}/target`)(response);
    },
    '/big-length': (response) => {
      response.end(Buffer.alloc(MAX_ISSUER_BYTES * 2, 1));
    },
    '/exact-cap': (response) => {
      response.end(Buffer.alloc(MAX_ISSUER_BYTES, 1));
    },
    // Twice the cap in one burst, then silence with the response left open:
    // only the size cap can end this fetch before its timeout.
    '/streamed': (response) => {
      response.write(Buffer.alloc(MAX_ISSUER_BYTES * 2, 1));
      response.on('close', () => {
        streamClosed.push('/streamed');
      });
    },
  };
  // A Map, so a request path can only select one of these handlers.
  const handlers = new Map(Object.entries(handlerTable));

  function route(request: http.IncomingMessage, response: http.ServerResponse) {
    const path = request.url ?? '/';
    seen.push({ path, headers: request.headers });
    const hop = /^\/redirect\/(\d+)$/u.exec(path);
    if (hop !== null) {
      const left = Number(hop[1]);
      redirectTo(left === 0 ? '/der' : `/redirect/${String(left - 1)}`)(
        response,
      );
      return;
    }
    // '/hang' and anything else never answers.
    const handler = handlers.get(path);
    if (typeof handler === 'function') handler(response);
  }

  beforeAll(async () => {
    server = http.createServer(route);
    bystander = http.createServer((request, response) => {
      bystanderSeen.push({
        path: request.url ?? '/',
        headers: request.headers,
      });
      response.end(DER);
    });
    secure = https.createServer(
      {
        pfx: certificateFixture('aia-server.p12'),
        passphrase: 'test-aia-server',
      },
      route,
    );
    await Promise.all([
      new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve)),
      new Promise<void>((resolve) => secure.listen(0, '127.0.0.1', resolve)),
      new Promise<void>((resolve) => bystander.listen(0, '127.0.0.1', resolve)),
    ]);
    bystanderOrigin = `127.0.0.1:${String((bystander.address() as AddressInfo).port)}`;
    base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    secureBase = `https://127.0.0.1:${String((secure.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    secure.closeAllConnections();
    bystander.closeAllConnections();
    await Promise.all([
      new Promise((resolve) => {
        bystander.close(resolve);
      }),
      new Promise((resolve) => {
        server.close(resolve);
      }),
      new Promise((resolve) => {
        secure.close(resolve);
      }),
    ]);
  });

  const fetcher = createNodeIssuerFetcher({ timeoutMs: SHORT_TIMEOUT_MS });

  it('returns a DER body', async () => {
    const body = await fetcher.fetch(`${base}/der`, signal());
    expect(Buffer.from(body ?? []).equals(DER)).toBe(true);
  });

  it('returns a PEM body', async () => {
    const body = await fetcher.fetch(`${base}/pem`, signal());
    expect(Buffer.from(body ?? []).toString('utf8')).toBe(
      new X509Certificate(DER).toString(),
    );
  });

  it('returns nothing for a 404 even with a certificate body', async () => {
    await expect(fetcher.fetch(`${base}/404`, signal())).resolves.toBeNull();
  });

  it('follows two redirects and refuses a third', async () => {
    const two = await fetcher.fetch(`${base}/redirect/1`, signal());
    expect(Buffer.from(two ?? []).equals(DER)).toBe(true);
    await expect(
      fetcher.fetch(`${base}/redirect/2`, signal()),
    ).resolves.toBeNull();
  });

  it.each(['/to-ftp', '/to-file'])(
    'does not follow the redirect %s',
    async (path) => {
      await expect(
        fetcher.fetch(`${base}${path}`, signal()),
      ).resolves.toBeNull();
    },
  );

  it.each(['/to-credentials', '/to-user-only', '/to-ftp-bystander'])(
    'never contacts the server a redirect %s names',
    async (path) => {
      bystanderSeen.length = 0;
      await expect(
        fetcher.fetch(`${base}${path}`, signal()),
      ).resolves.toBeNull();
      expect(bystanderSeen).toEqual([]);
    },
  );

  it('follows a redirect to a clean URL and sends it no authorization', async () => {
    bystanderSeen.length = 0;
    const body = await fetcher.fetch(`${base}/to-clean`, signal());
    expect(Buffer.from(body ?? []).equals(DER)).toBe(true);
    expect(bystanderSeen.map((request) => request.path)).toEqual(['/target']);
    expect(bystanderSeen[0]?.headers['authorization']).toBeUndefined();
  });

  it('discards a body whose content-length is over 64 KiB', async () => {
    await expect(
      fetcher.fetch(`${base}/big-length`, signal()),
    ).resolves.toBeNull();
  });

  it('accepts a body of exactly 64 KiB', async () => {
    const body = await fetcher.fetch(`${base}/exact-cap`, signal());
    expect(body?.length).toBe(MAX_ISSUER_BYTES);
  });

  it('stops reading a streamed body over 64 KiB long before the timeout', async () => {
    const slowTimeoutMs = 3000;
    const startedAt = Date.now();
    await expect(
      createNodeIssuerFetcher({ timeoutMs: slowTimeoutMs }).fetch(
        `${base}/streamed`,
        signal(),
      ),
    ).resolves.toBeNull();
    expect(Date.now() - startedAt).toBeLessThan(slowTimeoutMs / 2);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(streamClosed).toEqual(['/streamed']);
  });

  it('gives up when the server never answers', async () => {
    const startedAt = Date.now();
    await expect(fetcher.fetch(`${base}/hang`, signal())).resolves.toBeNull();
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(
      SHORT_TIMEOUT_MS - 20,
    );
  });

  it('gives nothing for an https server Node does not trust', async () => {
    await expect(
      fetcher.fetch(`${secureBase}/der`, signal()),
    ).resolves.toBeNull();
  });

  it('sends no cookie or authorization header, even after a Set-Cookie', async () => {
    seen.length = 0;
    await fetcher.fetch(`${base}/der`, signal());
    await fetcher.fetch(`${base}/der`, signal());
    expect(seen).toHaveLength(2);
    for (const request of seen) {
      expect(request.headers['cookie']).toBeUndefined();
      expect(request.headers['authorization']).toBeUndefined();
    }
  });

  it('gives nothing when the signal is aborted, before or during the fetch', async () => {
    const early = new AbortController();
    early.abort();
    await expect(
      fetcher.fetch(`${base}/der`, early.signal),
    ).resolves.toBeNull();
    const late = new AbortController();
    const pending = createNodeIssuerFetcher({ timeoutMs: 5000 }).fetch(
      `${base}/hang`,
      late.signal,
    );
    setTimeout(() => {
      late.abort();
    }, 50);
    await expect(pending).resolves.toBeNull();
  });

  it('gives nothing for a URL it must not fetch', async () => {
    await expect(
      fetcher.fetch('ftp://ca.test/i.cer', signal()),
    ).resolves.toBeNull();
    bystanderSeen.length = 0;
    await expect(
      fetcher.fetch(`http://u:p@${bystanderOrigin}/der`, signal()),
    ).resolves.toBeNull();
    expect(bystanderSeen).toEqual([]);
  });
});
