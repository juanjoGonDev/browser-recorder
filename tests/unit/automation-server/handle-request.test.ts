import { randomBytes } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { createRequestHandler } from '../../../src/automation-server/application/handle-request.ts';
import type { PublishedRuns } from '../../../src/automation-server/application/ports/published-runs.ts';
import {
  allowedHosts,
  parseRunBody,
} from '../../../src/automation-server/domain/http-contract.ts';

const TOKEN = randomBytes(24).toString('hex');
const VIEW = { slug: 'shop', name: 'Shop', inputs: [], results: [] };

function fakeRuns(overrides: Partial<PublishedRuns> = {}): PublishedRuns {
  return {
    list: () => Promise.resolve([VIEW]),
    describe: (slug) => Promise.resolve(slug === 'shop' ? VIEW : null),
    run: () => Promise.resolve({ kind: 'done', envelope: { status: 'ok' } }),
    ...overrides,
  };
}

function setup(runs = fakeRuns(), now = () => 0) {
  return createRequestHandler({
    runs,
    token: TOKEN,
    hosts: ['127.0.0.1:3030', 'localhost:3030'],
    clock: { now },
    isSameSecret: (a, b) => a === b,
    limits: { requestsPerMinute: 5, waitMs: 20, maxWaiting: 1, runMs: 1000 },
  });
}

function request(overrides: Record<string, unknown> = {}) {
  return {
    method: 'POST',
    path: '/v1/scripts/shop/run',
    host: '127.0.0.1:3030',
    origin: undefined,
    authorization: `Bearer ${TOKEN}`,
    readBody: () => Promise.resolve('{"input":{}}'),
    signal: new AbortController().signal,
    ...overrides,
  };
}

const sending = (body: string | null) => ({
  readBody: () => Promise.resolve(body),
});

describe('src/automation-server/application/handle-request.ts', () => {
  it.each([
    ['a foreign host', { host: 'evil.test' }],
    ['a wrong token', { authorization: 'Bearer nope' }],
  ])('never reads the body of %s', async (_title, headers) => {
    let reads = 0;
    const readBody = () => {
      reads += 1;
      return Promise.resolve('');
    };

    await setup()(request({ ...headers, readBody }));

    expect(reads).toBe(0);
  });

  it('answers health without a token and nothing else', async () => {
    const handle = setup();
    const health = { method: 'GET', authorization: undefined };

    await expect(
      handle(request({ ...health, path: '/health' })),
    ).resolves.toMatchObject({ status: 200 });
    await expect(
      handle(request({ ...health, path: '/v1/scripts' })),
    ).resolves.toMatchObject({ status: 401 });
  });

  it.each([
    ['a missing token', undefined],
    ['a wrong token', 'Bearer nope'],
    ['another scheme', `Basic ${TOKEN}`],
  ])('refuses %s without starting a run', async (_title, authorization) => {
    let runs = 0;
    const handle = setup(
      fakeRuns({
        run: () => {
          runs += 1;
          return Promise.resolve({ kind: 'unavailable' });
        },
      }),
    );

    await expect(handle(request({ authorization }))).resolves.toMatchObject({
      status: 401,
    });
    expect(runs).toBe(0);
  });

  it.each([
    ['a rebound host', { host: 'evil.test:3030' }],
    ['a foreign origin', { origin: 'http://evil.test' }],
  ])('refuses %s', async (_title, headers) => {
    await expect(setup()(request(headers))).resolves.toMatchObject({
      status: 403,
    });
  });

  it('lists, describes and runs published scripts', async () => {
    const handle = setup();
    const get = { method: 'GET' };

    await expect(
      handle(request({ ...get, path: '/v1/scripts' })),
    ).resolves.toStrictEqual({ status: 200, body: { scripts: [VIEW] } });
    await expect(
      handle(request({ ...get, path: '/v1/scripts/shop' })),
    ).resolves.toStrictEqual({ status: 200, body: VIEW });
    await expect(handle(request())).resolves.toStrictEqual({
      status: 200,
      body: { status: 'ok' },
    });
  });

  it.each([
    ['unknown', 404],
    ['unavailable', 503],
  ] as const)('maps a run that is %s to %i', async (kind, status) => {
    const handle = setup(fakeRuns({ run: () => Promise.resolve({ kind }) }));

    await expect(handle(request())).resolves.toMatchObject({ status });
  });

  it('maps refused input, a bad body, a bad path and a bad method', async () => {
    const handle = setup(
      fakeRuns({
        run: () => Promise.resolve({ kind: 'invalid', message: 'pin: no' }),
      }),
    );

    await expect(handle(request())).resolves.toStrictEqual({
      status: 400,
      body: { error: 'pin: no' },
    });
    await expect(
      handle(request(sending('{"script":"x"}'))),
    ).resolves.toMatchObject({ status: 400 });
    await expect(handle(request(sending(null)))).resolves.toMatchObject({
      status: 413,
    });
    await expect(
      handle(request({ path: '/v1/scripts/shop' })),
    ).resolves.toMatchObject({ status: 405 });
    await expect(handle(request({ path: '/nope' }))).resolves.toMatchObject({
      status: 404,
    });
  });

  it('runs one at a time: a waiter times out, one more is refused', async () => {
    let finish: () => void = () => undefined;
    const handle = setup(
      fakeRuns({
        run: () =>
          new Promise((resolve) => {
            finish = () => {
              resolve({ kind: 'done', envelope: {} });
            };
          }),
      }),
    );

    const first = handle(request());
    const second = handle(request());
    const third = handle(request());

    await expect(third).resolves.toMatchObject({ status: 429 });
    await expect(second).resolves.toMatchObject({ status: 409 });
    finish();
    await expect(first).resolves.toMatchObject({ status: 200 });
  });

  it('limits the request rate per minute', async () => {
    let time = 0;
    const handle = setup(fakeRuns(), () => time);
    for (let at = 0; at < 5; at += 1) await handle(request());

    await expect(handle(request())).resolves.toMatchObject({ status: 429 });
    time = 60_001;
    await expect(handle(request())).resolves.toMatchObject({ status: 200 });
  });

  it('does not let unauthenticated requests use up the quota', async () => {
    const handle = setup();
    for (let at = 0; at < 10; at += 1) {
      await handle(request({ authorization: 'Bearer nope' }));
    }

    await expect(handle(request())).resolves.toMatchObject({ status: 200 });
  });

  it('accepts the Host a client sends to port 80, which has no port', () => {
    expect(allowedHosts(['127.0.0.1'], 80)).toStrictEqual([
      '127.0.0.1:80',
      '127.0.0.1',
    ]);
    expect(allowedHosts(['127.0.0.1'], 3030)).toStrictEqual(['127.0.0.1:3030']);
  });

  it('accepts only an input object in a run body', () => {
    expect(parseRunBody('')).toStrictEqual({});
    expect(parseRunBody('{"input":{"a":1}}')).toStrictEqual({ a: 1 });
    expect(parseRunBody('[1]')).toBeNull();
    expect(parseRunBody('{"input":[1]}')).toBeNull();
    expect(parseRunBody('nope')).toBeNull();
  });
});
