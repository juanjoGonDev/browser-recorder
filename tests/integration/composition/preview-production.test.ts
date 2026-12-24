import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  createProductionServices,
  resolveProductionPaths,
} from '../../../src/composition/create-production-services.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import type { FixtureServer } from '../../support/fixture-server.ts';
import { startFixtureServer } from '../../support/fixture-server.ts';
import { createMemoryKeyStore } from '../../support/memory-certificate-vault.ts';
import { removeDirSync } from '../../support/remove-dir.ts';
import { resultRecording } from '../../support/result-recording.ts';
import { extractStep } from '../../support/result-steps.ts';
import { createScratchDir } from '../../support/scratch-root.ts';
import { cssTarget } from '../../support/workflow-steps.ts';

const LONG_WINDOW_MS = 30_000;

function filesUnder(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true }).map(String);
}

describe('result preview over the production wiring (headless, isolated)', () => {
  let server: FixtureServer;
  let scratch = '';

  beforeAll(async () => {
    server = await startFixtureServer();
    scratch = createScratchDir('preview-');
  });

  afterAll(async () => {
    await server.close();
    removeDirSync(scratch);
  });

  function setUp(slug: string, selector: string) {
    const step = extractStep(1, {
      target: cssTarget(selector, 'Price'),
      windowMs: LONG_WINDOW_MS,
    });
    const recording: Recording = {
      ...resultRecording(server.urlFor('results.html'), [step]),
      slug,
    };
    const paths = {
      ...resolveProductionPaths(import.meta.url),
      recordingsRoot: path.join(scratch, 'recordings'),
      appDataRoot: path.join(scratch, 'app-data'),
    };
    const folder = path.join(paths.recordingsRoot, slug);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      path.join(folder, 'recording.json'),
      JSON.stringify(recording),
    );
    const { replay } = createProductionServices({
      paths,
      isHeadless: true,
      keyStore: createMemoryKeyStore(),
    });
    const scripts = () =>
      filesUnder(folder).filter((name) => name.startsWith('inspect-'));
    const sessionFiles = () =>
      filesUnder(paths.appDataRoot).filter((name) =>
        /[\\/]sessions[\\/]/u.test(name),
      );
    const index = recording.events.indexOf(step);
    return { replay, recording, index, scripts, sessionFiles };
  }

  it('returns the value and leaves no script or profile behind', async () => {
    const { replay, recording, index, scripts, sessionFiles } = setUp(
      'preview-ok',
      '#price',
    );
    const signal = new AbortController().signal;

    const line = await replay.preview(recording, index, signal);

    expect(line).toContain('1.234,56');
    expect(scripts()).toEqual([]);
    expect(sessionFiles()).toEqual([]);
  }, 90_000);

  it('stops when cancelled and leaves no script or profile behind', async () => {
    const { replay, recording, index, scripts, sessionFiles } = setUp(
      'preview-cancel',
      '#never-there',
    );
    const cancel = new AbortController();
    const pending = replay.preview(recording, index, cancel.signal);
    const outcome = pending.catch((error: unknown) => error);
    await vi.waitFor(
      () => {
        expect(scripts()).toHaveLength(1);
      },
      { timeout: 30_000, interval: 50 },
    );
    await sleep(2000);
    const started = Date.now();

    cancel.abort();
    await expect(outcome).resolves.toMatchObject({
      message: expect.stringContaining('cancelled') as string,
    });

    expect(Date.now() - started).toBeLessThan(LONG_WINDOW_MS / 2);
    expect(scripts()).toEqual([]);
    expect(sessionFiles()).toEqual([]);
  }, 90_000);
});
