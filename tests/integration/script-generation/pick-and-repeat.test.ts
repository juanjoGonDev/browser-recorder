import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import {
  bookingRecording,
  type BookingOptions,
} from '../../support/booking-recording.ts';
import type { FixtureServer } from '../../support/fixture-server.ts';
import { startFixtureServer } from '../../support/fixture-server.ts';
import { runNodeModule } from '../../support/run-node-module.ts';
import type { NodeRun } from '../../support/run-node-module.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const BASE_ENV = {
  BROWSER_RECORDER_HEADLESS: '1',
  BROWSER_RECORDER_TODAY: '2026-12-10',
  TZ: 'UTC',
  // An empty path or flag is unset: never a real profile or keychain.
  BROWSER_RECORDER_USER_DATA_DIR: '',
  BROWSER_RECORDER_REAL_KEYCHAIN: '',
};
const PAGE = 'booking-calendar.html';
const NOT_FOUND_EXIT = 3;
const TECHNICAL_EXIT = 1;
const PICK_OFFSET_MS = 800;

describe('generated script with pick-first and repeat', () => {
  let server: FixtureServer;
  let scratch: string;

  beforeAll(async () => {
    server = await startFixtureServer();
    scratch = createScratchDir('pick-repeat-');
  });

  afterAll(async () => {
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  function execute(
    query: string,
    options: Partial<BookingOptions> = {},
    env: Readonly<Record<string, string>> = {},
  ): Promise<NodeRun> {
    server.clearReports();
    const recording = bookingRecording({
      url: server.urlFor(`${PAGE}?${query}`),
      ...options,
    });
    return runNodeModule(generateScript(recording), {
      directory: scratch,
      env: { ...BASE_ENV, ...env },
      shouldCloseStdin: false,
    });
  }

  it('books a slot in the month it opens on without paging', async () => {
    const run = await execute('open=2026-12-15,2026-12-20');
    expect(run.exitCode).toBe(0);
    expect(server.reports()).toEqual(['slot:2026-12-15']);
    // The repeat found its slot at once: its body never ran.
    expect(run.stdout).toMatch(/^::skip 3 3$/mu);
    expect(run.stdout).toMatch(/^::pick 4 1 \d+$/mu);
  });

  it('pages two months on and skips days that are full or too early', async () => {
    const run = await execute(
      'open=2026-12-01,2027-02-03,2027-02-04&full=2027-02-01',
    );
    expect(run.exitCode).toBe(0);
    expect(server.reports()).toEqual(['slot:2027-02-03']);
    expect([...run.stdout.matchAll(/^::iter 2 /gmu)]).toHaveLength(2);
  });

  it('exits 3 when the months run out before a slot shows up', async () => {
    const run = await execute('open=2026-12-01', { maxIterations: 2 });
    expect(run.exitCode).toBe(NOT_FOUND_EXIT);
    expect(run.stdout).toMatch(/^::none 2 exhausted$/mu);
    expect(server.reports()).toEqual([]);
  });

  it('carries on past an exhausted repeat when told to continue', async () => {
    const run = await execute('open=2026-12-01', {
      maxIterations: 1,
      ifExhausted: 'continue',
      pick: { ifNone: 'skip' },
    });
    expect(run.exitCode).toBe(0);
    expect(run.stdout).toMatch(/^::warn /mu);
    expect(server.reports()).toEqual([]);
  });

  it('fails with exit 3 when no candidate matches and ifNone is fail', async () => {
    const run = await execute('open=2026-12-01', { isPickOnly: true });
    expect(run.exitCode).toBe(NOT_FOUND_EXIT);
    expect(run.stdout).toMatch(/^::none 2 none-found$/mu);
  });

  it('skips the pick and finishes when no candidate matches and ifNone is skip', async () => {
    const run = await execute('open=2026-12-01', {
      isPickOnly: true,
      pick: { ifNone: 'skip' },
    });
    expect(run.exitCode).toBe(0);
    expect(run.stdout).toMatch(/^::skip 2 2$/mu);
    expect(server.reports()).toEqual([]);
  });

  it('stops with a technical error, not a not-found, on unreadable dates', async () => {
    const run = await execute('open=2026-12-15&bad=1', { isPickOnly: true });
    expect(run.exitCode).toBe(TECHNICAL_EXIT);
    expect(run.stdout).toContain('No candidate had a readable date');
    expect(server.reports()).toEqual([]);
  });

  it('picks once even while the page rebuilds its slots', async () => {
    const run = await execute('open=2026-12-15,2026-12-16&rerender=1');
    expect(run.exitCode).toBe(0);
    expect(server.reports()).toEqual(['slot:2026-12-15']);
  });

  it('keeps the recorded pause before the pick when replaying as recorded', async () => {
    const run = await execute('open=2026-12-15', { isPickOnly: true });
    const marker = /^::step 2 (\d+)$/mu.exec(run.stdout);
    expect(run.exitCode).toBe(0);
    expect(Number(marker?.[1])).toBeGreaterThanOrEqual(PICK_OFFSET_MS);
  });

  it('books the same slot with human timing', async () => {
    const run = await execute(
      'open=2027-01-05',
      {},
      { BROWSER_RECORDER_TIMING: 'human', BROWSER_RECORDER_SEED: '7' },
    );
    expect(run.exitCode).toBe(0);
    expect(server.reports()).toEqual(['slot:2027-01-05']);
  });

  // Node cannot send SIGINT to a child on Windows: the kill leaves Chromium
  // holding the scratch folder.
  it.skipIf(process.platform === 'win32')(
    'stops inside the loop on an interrupt before it books anything',
    async () => {
      server.clearReports();
      const recording = bookingRecording({
        url: server.urlFor(`${PAGE}?open=2030-01-01`),
        maxIterations: 50,
        untilWindowMs: 2000,
      });
      const run = await runNodeModule(generateScript(recording), {
        directory: scratch,
        env: BASE_ENV,
        shouldCloseStdin: false,
        signal: { name: 'SIGINT', afterOutput: '::iter' },
      });
      expect(run.exitCode).not.toBe(0);
      expect(server.reports()).toEqual([]);
    },
  );
});
