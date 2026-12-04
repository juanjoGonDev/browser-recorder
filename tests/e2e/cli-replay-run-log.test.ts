import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { RecordingEvent } from '../../src/shared/domain/recording-event.ts';
import {
  BUILD_TIMEOUT_MS,
  createTempPackageRoot,
  type CliRun,
  type TempPackageRoot,
} from '../support/cli-package-root.ts';
import { F5_SUPPORT_ID } from '../support/block-pages.ts';
import { startBlockSite, type BlockSite } from '../support/block-site.ts';
import { startFixtureServer } from '../support/fixture-server.ts';
import type { FixtureServer } from '../support/fixture-server.ts';
import { recordingOf } from '../support/golden-recordings.ts';

const TOKEN = 'tok-9f8e7d6c5b4a';
const SECRET = 'p@ss-€-secret';
const RUN_LOG_LINE = /^Run log: (.+)$/mu;
const KEPT_RUNS = 10;
const ONE_OVER_THE_LIMIT = KEPT_RUNS + 1;
/** Eleven headless launches, one after the other. */
const MANY_RUNS_TIMEOUT_MS = 300_000;

function opened(url: string): RecordingEvent[] {
  return [
    {
      kind: 'page-opened',
      offsetMs: 0,
      pageId: 'page1',
      openerPageId: null,
      cause: 'user',
      url: 'about:blank',
    },
    { kind: 'goto', offsetMs: 0, pageId: 'page1', url },
  ];
}

function fillSecret(url: string): RecordingEvent[] {
  return [
    ...opened(url),
    {
      kind: 'fill',
      offsetMs: 100,
      pageId: 'page1',
      target: {
        locator: { kind: 'label', text: 'Notes' },
        nth: null,
        framePath: [],
        description: 'Notes',
      },
      value: SECRET,
      isSensitive: true,
    },
  ];
}

function runFolders(pkg: TempPackageRoot, slug: string): string[] {
  const runs = path.join(pkg.root, 'recordings', slug, 'runs');
  try {
    return readdirSync(runs).sort();
  } catch {
    return [];
  }
}

function logFolderOf(run: CliRun): string {
  const folder = RUN_LOG_LINE.exec(run.stderr)?.[1];
  expect(folder).toBeDefined();
  return folder ?? '';
}

function allTextUnder(folder: string): string {
  return readdirSync(folder)
    .map((name) => readFileSync(path.join(folder, name)).toString('latin1'))
    .join('\n');
}

describe('node dist/main.js replay run log (temporary package root, headless)', () => {
  let pkg: TempPackageRoot;
  let site: BlockSite;
  let fixtures: FixtureServer;

  beforeAll(async () => {
    site = await startBlockSite();
    fixtures = await startFixtureServer();
    pkg = await createTempPackageRoot();
    const recordings = {
      blocked: opened(site.urlFor(`/f5?token=${TOKEN}`)),
      passing: opened(site.urlFor('/ok')),
      typing: fillSecret(`${fixtures.urlFor('typing.html')}?token=${TOKEN}`),
    };
    for (const [slug, events] of Object.entries(recordings)) {
      pkg.writeRecording(recordingOf(events, { slug, name: slug }));
    }
  }, BUILD_TIMEOUT_MS);

  afterAll(async () => {
    pkg.dispose();
    await site.close();
    await fixtures.close();
  });

  it('names the run folder on a blocked replay and keeps the block, the evidence and no token', async () => {
    const run = await pkg.run(['replay', 'blocked']);
    expect(run.code).toBe(1);
    const folder = logFolderOf(run);
    expect(path.dirname(folder).split(path.sep).slice(-3)).toStrictEqual([
      'recordings',
      'blocked',
      'runs',
    ]);
    const log = JSON.parse(
      readFileSync(path.join(folder, 'run.json'), 'utf8'),
    ) as {
      outcome: string;
      block: { vendor: string | null; supportId: string | null; url: string };
    };
    expect(log.outcome).toBe('failed');
    expect(log.block).toMatchObject({
      vendor: 'F5',
      supportId: F5_SUPPORT_ID,
      url: site.urlFor('/f5'),
    });
    expect(readdirSync(folder).some((name) => name.endsWith('.png'))).toBe(
      true,
    );
    expect(allTextUnder(folder)).not.toContain(TOKEN);
    expect(run.stdout + run.stderr).not.toContain(TOKEN);
  });

  it('prints no run log line on a passing replay but still keeps the log', async () => {
    const run = await pkg.run(['replay', 'passing']);
    expect(run.code).toBe(0);
    expect(run.stderr).toBe('');
    const [folder] = runFolders(pkg, 'passing');
    expect(folder).toBeDefined();
    const log = readFileSync(
      path.join(pkg.root, 'recordings', 'passing', 'runs', folder, 'run.json'),
      'utf8',
    );
    expect(JSON.parse(log)).toMatchObject({ outcome: 'succeeded' });
  });

  it('never writes a typed secret or a query token to the log or the output', async () => {
    const run = await pkg.run(['replay', 'typing']);
    expect(run.code).toBe(0);
    const [name] = runFolders(pkg, 'typing');
    const folder = path.join(pkg.root, 'recordings', 'typing', 'runs', name);
    const text = allTextUnder(folder);
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain(TOKEN);
    expect(run.stdout + run.stderr).not.toContain(SECRET);
  });

  it(
    'keeps the newest ten runs when an eleventh one is written',
    async () => {
      for (let count = 0; count < ONE_OVER_THE_LIMIT; count += 1) {
        const run = await pkg.run(['replay', 'passing']);
        expect(run.code).toBe(0);
      }
      const folders = runFolders(pkg, 'passing');
      expect(folders).toHaveLength(KEPT_RUNS);
    },
    MANY_RUNS_TIMEOUT_MS,
  );
});
