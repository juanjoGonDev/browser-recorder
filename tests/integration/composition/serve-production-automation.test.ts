import { randomBytes } from 'node:crypto';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { resolveProductionPaths } from '../../../src/composition/create-production-services.ts';
import { serveProductionAutomation } from '../../../src/composition/serve-production-automation.ts';
import {
  createFakeOutput,
  createFakeSignals,
} from '../../support/cli-fakes.ts';
import { removeDirSync } from '../../support/remove-dir.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

describe('src/composition/serve-production-automation.ts', () => {
  const scratch = createScratchDir('serve-');
  const paths = {
    ...resolveProductionPaths(import.meta.url),
    recordingsRoot: path.join(scratch, 'recordings'),
    appDataRoot: path.join(scratch, 'app-data'),
  };

  afterEach(() => {
    vi.unstubAllEnvs();
    removeDirSync(scratch);
  });

  it('serves nothing for a slug the library does not hold', async () => {
    const token = randomBytes(24).toString('hex');
    vi.stubEnv('BROWSER_RECORDER_SERVER_TOKEN', token);
    const output = createFakeOutput();
    const signals = createFakeSignals();
    const exit = serveProductionAutomation(
      { host: '127.0.0.1', port: 0, publish: ['missing'] },
      { paths, isHeadless: true },
      { output, signals },
    );
    await expect.poll(() => output.stdout()).toContain('http://');
    const url = /http:\/\/\S+/u.exec(output.stdout())?.[0] ?? '';
    const headers = { authorization: `Bearer ${token}` };

    const listed = await fetch(`${url}/v1/scripts`, { headers });
    const run = await fetch(`${url}/v1/scripts/missing/run`, {
      method: 'POST',
      headers,
    });
    signals.emit('SIGTERM');

    await expect(listed.json()).resolves.toStrictEqual({ scripts: [] });
    expect(run.status).toBe(404);
    await expect(exit).resolves.toBe(0);
  });
});
