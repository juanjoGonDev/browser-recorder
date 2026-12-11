import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import type { Target } from '../../../src/shared/domain/locator.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { F5_SUPPORT_ID } from '../../support/block-pages.ts';
import type { BlockSite } from '../../support/block-site.ts';
import { startBlockSite } from '../../support/block-site.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { runNodeModule } from '../../support/run-node-module.ts';
import type { NodeRun } from '../../support/run-node-module.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const PROMPT_MS = 2000;
const HEADLESS = { BROWSER_RECORDER_HEADLESS: '1' };

const FIRST_PAGE: RecordingEvent = {
  kind: 'page-opened',
  offsetMs: 0,
  pageId: 'page1',
  openerPageId: null,
  cause: 'user',
  url: 'about:blank',
};

function css(selector: string): Target {
  return {
    locator: { kind: 'css', selector },
    nth: null,
    framePath: [],
    description: selector,
  };
}

function goto(offsetMs: number, url: string): RecordingEvent {
  return { kind: 'goto', offsetMs, pageId: 'page1', url };
}

function click(offsetMs: number, selector: string): RecordingEvent {
  return {
    kind: 'click',
    offsetMs,
    pageId: 'page1',
    target: css(selector),
    button: 'left',
    modifiers: [],
  };
}

interface Marker {
  readonly [key: string]: unknown;
}

function markersOf(run: NodeRun, kind: string): Marker[] {
  return run.stdout
    .split('\n')
    .filter((line) => line.startsWith(`::${kind} `))
    .map((line) => JSON.parse(line.slice(kind.length + 3)) as Marker);
}

function stepMarkers(run: NodeRun): { index: number; ms: number }[] {
  return [...run.stdout.matchAll(/^::step (\d+) (\d+)$/gmu)].map((match) => ({
    index: Number(match[1]),
    ms: Number(match[2]),
  }));
}

describe('block detection in generated scripts against a loopback site', () => {
  let site: BlockSite;
  let scratch: string;

  beforeAll(async () => {
    site = await startBlockSite();
    scratch = createScratchDir('block-detection-');
  });

  afterAll(async () => {
    await site.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  async function execute(events: readonly RecordingEvent[], hasRunDir = true) {
    const runDir = mkdtempSync(path.join(scratch, 'run-'));
    const directory = mkdtempSync(path.join(scratch, 'script-'));
    const env = hasRunDir
      ? { ...HEADLESS, BROWSER_RECORDER_RUN_DIR: runDir }
      : HEADLESS;
    const run = await runNodeModule(
      generateScript(recordingOf([FIRST_PAGE, ...events])),
      {
        directory,
        env,
        shouldCloseStdin: false,
      },
    );
    return { run, runDir, directory };
  }

  async function expectBlock(route: string, expected: Marker, message: RegExp) {
    const { run, runDir } = await execute([goto(0, site.urlFor(route))]);
    const [block] = markersOf(run, 'block');
    expect(block).toMatchObject(expected);
    expect(run.stdout).toMatch(message);
    expect(run.exitCode).toBe(1);
    const lastStep = stepMarkers(run).at(-1);
    expect(Number(block['ms']) - (lastStep?.ms ?? 0)).toBeLessThan(PROMPT_MS);
    expect(readdirSync(runDir).sort()).toStrictEqual([
      'page-1.html',
      'page-1.png',
    ]);
    return run;
  }

  it('stops at an F5 page served with status 200 and names vendor and support ID', async () => {
    const run = await expectBlock(
      '/f5',
      {
        step: 1,
        tab: 1,
        reason: 'signature',
        status: 200,
        vendor: 'F5',
        supportId: F5_SUPPORT_ID,
        url: site.urlFor('/f5'),
      },
      new RegExp(
        `::error 1 "Blocked by F5 at \\S+/f5 \\(HTTP 200, support ID ${F5_SUPPORT_ID}\\)"`,
        'u',
      ),
    );
    expect(markersOf(run, 'evidence')).toStrictEqual([
      {
        tab: 1,
        screenshot: 'page-1.png',
        html: 'page-1.html',
        isHtmlTruncated: false,
      },
    ]);
    expect(run.stdout.indexOf('::block')).toBeLessThan(
      run.stdout.indexOf('::error'),
    );
  });

  it('stops at a 403 without signature and at a 429', async () => {
    const forbidden = await expectBlock(
      '/forbidden',
      { status: 403, reason: 'status', vendor: null, supportId: null },
      /::error 1 "Blocked at \S+ \(HTTP 403, vendor unknown\)"/u,
    );
    const tooMany = await expectBlock(
      '/too-many',
      { status: 429, reason: 'status', vendor: null },
      /\(HTTP 429, vendor unknown\)/u,
    );
    expect(markersOf(forbidden, 'block')).toHaveLength(1);
    expect(markersOf(tooMany, 'block')).toHaveLength(1);
  });

  it('stops at a vendor page that answers a POST', async () => {
    const { run } = await execute([
      goto(0, site.urlFor('/links')),
      click(300, '#post-f5'),
    ]);
    expect(markersOf(run, 'nav').map((nav) => nav['method'])).toContain('POST');
    expect(markersOf(run, 'block')[0]).toMatchObject({
      step: 2,
      vendor: 'F5',
      status: 200,
    });
    expect(run.exitCode).toBe(1);
  });

  it('fails a wait-for-url at once instead of after its 30 s timeout', async () => {
    const startedAt = performance.now();
    const waitStep: RecordingEvent = {
      kind: 'wait-for-url',
      offsetMs: 500,
      pageId: 'page1',
      url: site.urlFor('/done'),
    };
    const { run } = await execute([
      goto(0, site.urlFor('/links')),
      click(300, '#to-f5'),
      waitStep,
    ]);
    expect(markersOf(run, 'block')[0]).toMatchObject({ vendor: 'F5' });
    expect(run.stdout).not.toContain('Timed out');
    expect(performance.now() - startedAt).toBeLessThan(15_000);
    expect(run.exitCode).toBe(1);
  });

  it('fails a wait-for-url that is already waiting when the block answers', async () => {
    const startedAt = performance.now();
    const { run } = await execute([
      goto(0, site.urlFor('/links')),
      click(300, '#to-slow-f5'),
      {
        kind: 'wait-for-url',
        offsetMs: 400,
        pageId: 'page1',
        url: site.urlFor('/done'),
      },
    ]);
    expect(markersOf(run, 'block')[0]).toMatchObject({ vendor: 'F5' });
    expect(run.stdout).not.toContain('Timed out');
    expect(performance.now() - startedAt).toBeLessThan(15_000);
    expect(run.exitCode).toBe(1);
  });

  it('stops when a popup lands on a block page and keeps evidence of both tabs', async () => {
    const popup: RecordingEvent = {
      kind: 'page-opened',
      offsetMs: 800,
      pageId: 'page2',
      openerPageId: 'page1',
      cause: 'action',
      url: site.urlFor('/cloudflare'),
    };
    const { run, runDir } = await execute([
      goto(0, site.urlFor('/links')),
      click(300, '#popup'),
      popup,
    ]);
    expect(markersOf(run, 'block')[0]).toMatchObject({
      tab: 2,
      vendor: 'Cloudflare',
      status: 200,
    });
    expect(readdirSync(runDir).sort()).toStrictEqual([
      'page-1.html',
      'page-1.png',
      'page-2.html',
      'page-2.png',
    ]);
    expect(run.exitCode).toBe(1);
  });

  it('lets ordinary pages pass: 200, 404, a page mentioning rejected, an iframe and a script that answer 403', async () => {
    const routes = [
      '/ok',
      '/missing',
      '/mentions-rejected',
      '/frame-forbidden',
      '/script-forbidden',
    ];
    const { run, runDir } = await execute(
      routes.map((route, index) => goto(index * 300, site.urlFor(route))),
    );
    expect(run.stdout).not.toContain('::block');
    expect(run.exitCode).toBe(0);
    expect(readdirSync(runDir)).toStrictEqual([]);
    const requests = markersOf(run, 'request');
    expect(requests.map((request) => request['status'])).toEqual(
      expect.arrayContaining([404, 403]),
    );
    expect(
      markersOf(run, 'nav').filter((nav) => nav['tab'] === 1),
    ).toHaveLength(routes.length);
  });

  it('still stops without a run directory and writes nothing', async () => {
    const { run, directory } = await execute(
      [goto(0, site.urlFor('/f5'))],
      false,
    );
    expect(markersOf(run, 'block')[0]).toMatchObject({ vendor: 'F5' });
    expect(markersOf(run, 'evidence')).toStrictEqual([]);
    expect(run.exitCode).toBe(1);
    expect(readdirSync(directory)).toStrictEqual(['subject.mjs']);
  });
});
