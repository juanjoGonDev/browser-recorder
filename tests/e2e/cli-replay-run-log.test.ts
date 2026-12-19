import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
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

/** Decoded as UTF-8, so a non-ASCII secret can be found when it is there. */
function allTextUnder(folder: string): string {
  return readdirSync(folder)
    .map((name) => readFileSync(path.join(folder, name)).toString('utf8'))
    .join('\n');
}

function recordingFiles(pkg: TempPackageRoot, slug: string): Buffer[] {
  const folder = path.join(pkg.root, 'recordings', slug);
  return ['recording.json', 'script.mjs'].map((name) =>
    readFileSync(path.join(folder, name)),
  );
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
      limited: opened(site.urlFor('/too-many')),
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

  it('says on the failure line that F5 blocked the step, with status and support ID', async () => {
    const run = await pkg.run(['replay', 'blocked']);
    expect(run.code).toBe(1);
    const failure = /^✖ .*$/mu.exec(run.stderr)?.[0] ?? '';
    expect(failure).toContain('Blocked by F5');
    expect(failure).toContain(site.urlFor('/f5'));
    expect(failure).toContain(`HTTP 200, support ID ${F5_SUPPORT_ID}`);
  });

  it('says on the failure line that the site answered 429', async () => {
    const run = await pkg.run(['replay', 'limited']);
    expect(run.code).toBe(1);
    const failure = /^✖ .*$/mu.exec(run.stderr)?.[0] ?? '';
    expect(failure).toContain(`Blocked at ${site.urlFor('/too-many')}`);
    expect(failure).toContain('HTTP 429');
    expect(RUN_LOG_LINE.test(run.stderr)).toBe(true);
  });

  it('leaves recording.json and script.mjs byte for byte unchanged by a blocked replay', async () => {
    await pkg.run(['replay', 'blocked']);
    const before = recordingFiles(pkg, 'blocked');
    const run = await pkg.run(['replay', 'blocked']);
    expect(run.code).toBe(1);
    const after = recordingFiles(pkg, 'blocked');
    expect(before[0].length).toBeGreaterThan(0);
    expect(before[1].length).toBeGreaterThan(0);
    expect(after[0].equals(before[0])).toBe(true);
    expect(after[1].equals(before[1])).toBe(true);
  });

  it('finds a planted non-ASCII secret, so the on-disk check can fail', () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'br-secret-probe-'));
    try {
      writeFileSync(
        path.join(folder, 'run.json'),
        JSON.stringify({ x: SECRET }),
      );
      expect(allTextUnder(folder)).toContain(SECRET);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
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
