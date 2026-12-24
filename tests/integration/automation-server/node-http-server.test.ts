import { randomBytes } from 'node:crypto';
import { request } from 'node:http';

import { describe, expect, it } from 'vitest';

import {
  isSameSecret,
  startHttpServer,
} from '../../../src/automation-server/adapters/node-http-server.ts';
import { readServerToken } from '../../../src/automation-server/adapters/env-token-source.ts';
import type { HttpRequest } from '../../../src/automation-server/domain/http-contract.ts';

const LIMITS = { host: '127.0.0.1', port: 0, maxBodyBytes: 64 };

function call(port: number, body: string): Promise<[number, string]> {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      { host: '127.0.0.1', port, method: 'POST', path: '/x' },
      (response) => {
        let text = '';
        response.on('data', (chunk: Buffer) => (text += chunk.toString()));
        response.on('end', () => {
          resolve([response.statusCode ?? 0, text]);
        });
      },
    );
    outgoing.on('error', reject);
    outgoing.end(body);
  });
}

/** Promises 50 bytes, sends `sent` and leaves the request open. */
function unfinished(port: number, sent: string) {
  const outgoing = request({
    host: '127.0.0.1',
    port,
    method: 'POST',
    path: '/x',
    headers: { 'content-length': '50' },
  });
  const status = new Promise<number>((resolve) => {
    outgoing.on('response', (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    outgoing.on('error', () => {
      resolve(0);
    });
  });
  outgoing.write(sent);
  return { status, drop: () => outgoing.destroy() };
}

const REFUSED = { status: 401, body: { error: 'No.' } };

describe('src/automation-server/adapters/node-http-server.ts', () => {
  it('answers a refusal without waiting for the body', async () => {
    const server = await startHttpServer(
      () => Promise.resolve(REFUSED),
      LIMITS,
    );
    const pending = unfinished(server.port, 'hi');

    await expect(pending.status).resolves.toBe(401);
    await server.close();
  });

  it('closes while a body it is reading never ends', async () => {
    let started: () => void = () => undefined;
    const isStarted = new Promise<void>((resolve) => (started = resolve));
    const server = await startHttpServer(async (incoming) => {
      started();
      await incoming.readBody();
      return REFUSED;
    }, LIMITS);
    const pending = unfinished(server.port, 'hi');
    await isStarted;

    await server.close();

    await expect(pending.status).resolves.toBeGreaterThanOrEqual(0);
    pending.drop();
  });

  it('refuses a body past the cap without waiting for its end', async () => {
    const server = await startHttpServer(
      async (incoming) => ({
        status: (await incoming.readBody()) === null ? 413 : 200,
        body: {},
      }),
      { ...LIMITS, maxBodyBytes: 1 },
    );
    const pending = unfinished(server.port, 'hi');

    await expect(pending.status).resolves.toBe(413);
    await server.close();
    pending.drop();
  });

  it('serves the handler on loopback and caps the body', async () => {
    const seen: HttpRequest[] = [];
    const server = await startHttpServer(async (incoming) => {
      const body = await incoming.readBody();
      if (body === null) return { status: 413, body: {} };
      seen.push(incoming);
      return { status: 200, body: { ok: true } };
    }, LIMITS);

    await expect(call(server.port, 'hi')).resolves.toStrictEqual([
      200,
      '{"ok":true}',
    ]);
    const [status] = await call(server.port, 'x'.repeat(65));
    await server.close();

    expect(status).toBe(413);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.host).toBe(`127.0.0.1:${String(server.port)}`);
  });

  it('aborts a running request on close and waits for it once', async () => {
    let settled = 0;
    let started: () => void = () => undefined;
    const isStarted = new Promise<void>((resolve) => (started = resolve));
    const server = await startHttpServer(
      (incoming) =>
        new Promise((resolve) => {
          incoming.signal.addEventListener('abort', () => {
            settled += 1;
            resolve({ status: 503, body: {} });
          });
          started();
        }),
      LIMITS,
    );
    const pending = call(server.port, '').catch(() => undefined);
    await isStarted;

    await server.close();
    await pending;

    expect(settled).toBe(1);
  });

  it('compares secrets of any length', () => {
    const secret = randomBytes(16).toString('hex');
    expect(isSameSecret(secret, secret)).toBe(true);
    expect(isSameSecret(secret, `${secret}x`)).toBe(false);
  });
});

describe('src/automation-server/adapters/env-token-source.ts', () => {
  const secret = randomBytes(16).toString('hex');

  it('reads the token from the environment or a file', () => {
    const readText = () => `${secret}\n`;
    expect(
      readServerToken({ BROWSER_RECORDER_SERVER_TOKEN: secret }, readText),
    ).toBe(secret);
    expect(
      readServerToken(
        { BROWSER_RECORDER_SERVER_TOKEN_FILE: '/run/token' },
        readText,
      ),
    ).toBe(secret);
  });

  it('has no token when there is none, it is short or unreadable', () => {
    const fail = () => {
      throw new Error('ENOENT');
    };
    expect(readServerToken({}, fail)).toBeNull();
    expect(
      readServerToken({ BROWSER_RECORDER_SERVER_TOKEN: 'short' }, fail),
    ).toBeNull();
    expect(
      readServerToken({ BROWSER_RECORDER_SERVER_TOKEN_FILE: '/no' }, fail),
    ).toBeNull();
  });
});
