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
  let base = '';
  let secureBase = '';
  const seen: Seen[] = [];
  const streamClosed: string[] = [];

  const redirectTo = (location: string) => (response: http.ServerResponse) => {
    response.writeHead(302, { location }).end();
  };
  const handlers: Readonly<
    Partial<Record<string, (response: http.ServerResponse) => void>>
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
    '/to-credentials': redirectTo('http://u:p@127.0.0.1/i.cer'),
    '/big-length': (response) => {
      response.end(Buffer.alloc(MAX_ISSUER_BYTES * 2, 1));
    },
    '/exact-cap': (response) => {
      response.end(Buffer.alloc(MAX_ISSUER_BYTES, 1));
    },
    '/streamed': (response) => {
      const timer = setInterval(() => {
        response.write(Buffer.alloc(8192, 1));
      }, 5);
      response.on('close', () => {
        clearInterval(timer);
        streamClosed.push('/streamed');
      });
    },
  };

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
    handlers[path]?.(response);
  }

  beforeAll(async () => {
    server = http.createServer(route);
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
    ]);
    base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    secureBase = `https://127.0.0.1:${String((secure.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    secure.closeAllConnections();
    await Promise.all([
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

  it.each(['/to-ftp', '/to-file', '/to-credentials'])(
    'does not follow the redirect %s',
    async (path) => {
      await expect(
        fetcher.fetch(`${base}${path}`, signal()),
      ).resolves.toBeNull();
    },
  );

  it('discards a body whose content-length is over 64 KiB', async () => {
    await expect(
      fetcher.fetch(`${base}/big-length`, signal()),
    ).resolves.toBeNull();
  });

  it('accepts a body of exactly 64 KiB', async () => {
    const body = await fetcher.fetch(`${base}/exact-cap`, signal());
    expect(body?.length).toBe(MAX_ISSUER_BYTES);
  });

  it('stops reading a streamed body over 64 KiB and closes the connection', async () => {
    await expect(
      fetcher.fetch(`${base}/streamed`, signal()),
    ).resolves.toBeNull();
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
    await expect(
      fetcher.fetch('http://u:p@127.0.0.1/i.cer', signal()),
    ).resolves.toBeNull();
  });
});
