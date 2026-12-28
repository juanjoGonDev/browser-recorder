import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { resolveProductionPaths } from '../../../src/composition/create-production-services.ts';
import { serveProductionAutomation } from '../../../src/composition/serve-production-automation.ts';
import {
  createFakeOutput,
  createFakeSignals,
} from '../../support/cli-fakes.ts';
import type { FixtureServer } from '../../support/fixture-server.ts';
import { startFixtureServer } from '../../support/fixture-server.ts';
import { removeDirSync } from '../../support/remove-dir.ts';
import { resultRecording } from '../../support/result-recording.ts';
import { extractStep } from '../../support/result-steps.ts';
import { createScratchDir } from '../../support/scratch-root.ts';
import { cssTarget } from '../../support/workflow-steps.ts';

describe('src/composition/serve-production-automation.ts', () => {
  const scratch = createScratchDir('serve-');
  const paths = {
    ...resolveProductionPaths(import.meta.url),
    recordingsRoot: path.join(scratch, 'recordings'),
    appDataRoot: path.join(scratch, 'app-data'),
  };
  const token = randomBytes(24).toString('hex');
  let site: FixtureServer;

  function seed(slug: string): void {
    const price = extractStep(1, {
      target: cssTarget('#price', 'Price'),
      transforms: [{ kind: 'money', decimal: ',', group: '.' }],
      type: 'money',
    });
    const recording = {
      ...resultRecording(site.urlFor('results.html'), [price]),
      slug,
    };
    const folder = path.join(paths.recordingsRoot, slug);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      path.join(folder, 'recording.json'),
      JSON.stringify(recording),
    );
  }

  beforeAll(async () => {
    site = await startFixtureServer();
    seed('shop');
    seed('private');
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await site.close();
    removeDirSync(scratch);
  });

  function serve(publish: readonly string[]) {
    vi.stubEnv('BROWSER_RECORDER_SERVER_TOKEN', token);
    const output = createFakeOutput();
    const signals = createFakeSignals();
    const exit = serveProductionAutomation(
      { host: '127.0.0.1', port: 0, publish: [...publish] },
      { paths, isHeadless: true },
      { output, signals },
    );
    return { output, signals, exit };
  }

  function post(url: string, bearer: string): Promise<Response> {
    return fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${bearer}` },
    });
  }

  function sessionFiles(): string[] {
    if (!existsSync(paths.appDataRoot)) return [];
    return readdirSync(paths.appDataRoot, { recursive: true })
      .map(String)
      .filter((name) => /[\\/]sessions[\\/]/u.test(name));
  }

  it('runs a published recording for its caller and shuts down', async () => {
    const { output, signals, exit } = serve(['shop']);
    await expect.poll(() => output.stdout()).toContain('http://');
    const url = /http:\/\/\S+/u.exec(output.stdout())?.[0] ?? '';

    const ran = await post(`${url}/v1/scripts/shop/run`, token);
    const refused = await post(`${url}/v1/scripts/shop/run`, `${token}x`);
    const hidden = await post(`${url}/v1/scripts/private/run`, token);

    await expect(ran.json()).resolves.toMatchObject({
      resultsVersion: 1,
      slug: 'shop',
      status: 'succeeded',
      output: { price: { amount: 1234.56, currency: 'EUR' } },
      error: null,
    });
    expect(refused.status).toBe(401);
    expect(hidden.status).toBe(404);
    signals.emit('SIGTERM');
    await expect(exit).resolves.toBe(0);
    await expect(fetch(`${url}/health`)).rejects.toThrow();
    expect(sessionFiles()).toEqual([]);
  }, 90_000);

  it('does not start for a slug the library does not hold', async () => {
    const { output, exit } = serve(['missing']);

    await expect(exit).resolves.toBe(1);
    expect(output.stderr()).toContain('"missing"');
    expect(output.stdout()).toBe('');
  });
});
