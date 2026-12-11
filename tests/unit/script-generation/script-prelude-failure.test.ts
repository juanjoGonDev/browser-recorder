import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { scriptPrelude } from '../../../src/script-generation/domain/script-prelude.ts';
import { F5_PAGE } from '../../support/block-pages.ts';
import { runNodeModule } from '../../support/run-node-module.ts';
import type { NodeRunOptions } from '../../support/run-node-module.ts';

const FAR_OFFSET_MS = 60_000;
const PROMPT_MS = 2_000;
const SLOW_BODY_MS = 150;

/** A runtime on a fake context whose pages answer CDP calls and can respond. */
const FAKES = String.raw`
import { EventEmitter } from 'node:events';
const trail = [];
const context = new EventEmitter();
const page = new EventEmitter();
page.isClosed = () => false;
page.mainFrame = () => ({ url: () => 'about:blank' });
page.waitForLoadState = async () => {};
context.pages = () => [page];
context.newCDPSession = async () => ({
  send: async (method) => {
    if (method === 'Page.captureScreenshot') return { data: Buffer.from('png').toString('base64') };
    if (method === 'DOM.getDocument') return { root: { nodeId: 1 } };
    return { outerHTML: '<html>evidence</html>' };
  },
  detach: async () => {},
});
const close = async () => { process.stdout.write('closed\n'); };
const rt = createRuntime(context, { close, navigationTimeoutMs: 30000 });
const mainDocument = (status, body, url = 'https://h.test/login?token=abc') => ({
  url: () => url,
  status: () => status,
  headers: () => ({ 'content-type': 'text/html' }),
  body: async () => Buffer.from(body),
  request: () => ({
    isNavigationRequest: () => true,
    method: () => 'GET',
    frame: () => ({ parentFrame: () => null, page: () => page }),
  }),
});
`;

function run(body: string, options?: NodeRunOptions) {
  return runNodeModule(`${scriptPrelude}\n${FAKES}\n${body}\n`, options);
}

function lines(stdout: string): string[] {
  return stdout.split('\n').filter((line) => line !== '');
}

describe('src/script-generation/domain/script-prelude.ts failure handling', () => {
  let runDir: string;

  beforeEach(() => {
    runDir = mkdtempSync(path.join(tmpdir(), 'prelude-failure-'));
  });

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true });
  });

  const env = (): Record<string, string> => ({
    BROWSER_RECORDER_RUN_DIR: runDir,
  });

  it('reports, keeps evidence, closes the browser and exits with 1, in that order', async () => {
    const result = await run(
      `rt.start(); rt.mark(2); await rt.fail(new Error('boom'));`,
      { env: env() },
    );
    const out = lines(result.stdout);
    expect(out.map((line) => line.split(' ')[0])).toStrictEqual([
      '::step',
      '::error',
      '::evidence',
      'closed',
    ]);
    expect(out[1]).toBe('::error 2 "boom"');
    expect(readdirSync(runDir).sort()).toStrictEqual([
      'page-1.html',
      'page-1.png',
    ]);
    expect(result.exitCode).toBe(1);
  });

  it('lets the first failure win and closes once', async () => {
    const result = await run(
      `rt.start(); rt.mark(0);
       const first = rt.fail(new Error('first'));
       const second = rt.fail(new Error('second'));
       await Promise.all([first, second]);`,
    );
    const out = lines(result.stdout);
    expect(out.filter((line) => line.startsWith('::error'))).toStrictEqual([
      '::error 0 "first"',
    ]);
    expect(out.filter((line) => line === 'closed')).toHaveLength(1);
  });

  it('does nothing when it fails after done', async () => {
    const result = await run(
      `rt.start(); rt.mark(0); rt.done(); await rt.fail(new Error('late'));`,
      { env: env() },
    );
    expect(
      lines(result.stdout).some((line) => line.startsWith('::error')),
    ).toBe(false);
    expect(readdirSync(runDir)).toStrictEqual([]);
    expect(result.exitCode).toBe(0);
  });

  it('writes no evidence and still fails when the run directory variable is missing', async () => {
    const result = await run(
      `rt.start(); rt.mark(0); await rt.fail(new Error('x'));`,
    );
    expect(
      lines(result.stdout).some((line) => line.startsWith('::evidence')),
    ).toBe(false);
    expect(result.exitCode).toBe(1);
  });

  it('stops a step that waits for its offset as soon as a block arrives', async () => {
    const result = await run(
      `rt.start(); rt.mark(0);
       setTimeout(() => context.emit('response', mainDocument(200, ${JSON.stringify(F5_PAGE)})), 50);
       const startedAt = performance.now();
       try { await rt.at(${String(FAR_OFFSET_MS)}); } catch (error) { await rt.fail(error); }
       console.log('waited ' + Math.round(performance.now() - startedAt));`,
      { env: env() },
    );
    const out = lines(result.stdout);
    expect(out.find((line) => line.startsWith('::block'))).toContain(
      '"vendor":"F5"',
    );
    expect(out.findIndex((line) => line.startsWith('::block'))).toBeLessThan(
      out.findIndex((line) => line.startsWith('::error')),
    );
    expect(
      Number(
        (out.find((line) => line.startsWith('waited ')) ?? '').split(' ')[1],
      ),
    ).toBeLessThan(PROMPT_MS);
    expect(result.exitCode).toBe(1);
  });

  it('stops a wait for a navigation, a new tab and a file chooser at once', async () => {
    const result = await run(
      `rt.start(); rt.mark(0);
       const waits = [
         rt.waitForNavigation(page, 'https://h.test/done'),
         rt.nextPage(),
         rt.filesSet(0),
       ].map((wait) => wait.then(() => 'resolved', (error) => error.message));
       context.emit('response', mainDocument(429, 'slow down'));
       console.log(JSON.stringify(await Promise.all(waits)));`,
    );
    const outcomes = JSON.parse(
      lines(result.stdout).find((line) => line.startsWith('[')) ?? '[]',
    ) as string[];
    expect(outcomes).toStrictEqual([
      'Blocked at https://h.test/login (HTTP 429, vendor unknown)',
      'Blocked at https://h.test/login (HTTP 429, vendor unknown)',
      'Blocked at https://h.test/login (HTTP 429, vendor unknown)',
    ]);
  });

  it('ends the process without waiting for a pending offset after a failure', async () => {
    const startedAt = performance.now();
    const result = await run(
      `rt.start(); rt.mark(0);
       const pending = rt.at(${String(FAR_OFFSET_MS)}).catch(() => {});
       await rt.fail(new Error('stop'));`,
    );
    expect(result.exitCode).toBe(1);
    expect(performance.now() - startedAt).toBeLessThan(PROMPT_MS * 5);
  });

  it('fails the settle phase when a block arrives while it waits', async () => {
    const result = await run(
      `rt.start(); rt.mark(0);
       context.emit('request', { url: () => 'https://h.test/slow' });
       setTimeout(() => context.emit('response', mainDocument(403, 'no')), 50);
       try { await rt.settle(); console.log('settled'); } catch (error) { await rt.fail(error); }`,
    );
    expect(lines(result.stdout)).not.toContain('settled');
    expect(result.exitCode).toBe(1);
  });

  it('does not let a step act on a page whose body is still being checked', async () => {
    const result = await run(
      `rt.start(); rt.mark(0);
       const slow = mainDocument(200, ${JSON.stringify(F5_PAGE)});
       slow.body = async () => { await new Promise((r) => setTimeout(r, ${String(SLOW_BODY_MS)})); return Buffer.from(${JSON.stringify(F5_PAGE)}); };
       context.emit('response', slow);
       try { await rt.at(0, { isPassive: true }); console.log('acted'); } catch (error) { console.log('stopped ' + error.message); }`,
    );
    const out = lines(result.stdout);
    expect(out).not.toContain('acted');
    expect(out.find((line) => line.startsWith('stopped '))).toContain(
      'Blocked by F5',
    );
  });

  it('does not end the settle phase while a page body is still being checked', async () => {
    const result = await run(
      `const quick = createRuntime(context, { close, quietWindowMs: 0, settlePollMs: 5 });
       quick.start(); quick.mark(0);
       const slow = mainDocument(200, ${JSON.stringify(F5_PAGE)});
       slow.body = async () => { await new Promise((r) => setTimeout(r, ${String(SLOW_BODY_MS)})); return Buffer.from(${JSON.stringify(F5_PAGE)}); };
       context.emit('response', slow);
       try { await quick.settle(); console.log('settled'); } catch (error) { console.log('stopped ' + error.message); }`,
    );
    const out = lines(result.stdout);
    expect(out).not.toContain('settled');
    expect(out.find((line) => line.startsWith('stopped '))).toContain(
      'Blocked by F5',
    );
  });

  it('writes no evidence and prints no error for a failure that arrives after an abort', async () => {
    const result = await run(
      `rt.start(); rt.mark(0);
       rt.onAbort(async () => { await new Promise((r) => setTimeout(r, ${String(SLOW_BODY_MS)})); });
       await new Promise((r) => setTimeout(r, 60));
       await rt.fail(new Error('late'));
       await new Promise((r) => setTimeout(r, 1000));`,
      { env: env(), stdin: 'abort\n' },
    );
    expect(
      lines(result.stdout).filter((line) => line.startsWith('::error')),
    ).toStrictEqual([]);
    expect(readdirSync(runDir)).toStrictEqual([]);
    expect(result.exitCode).toBe(130);
  });

  it('prints navigation markers with reduced urls for every document', async () => {
    const result = await run(
      `rt.start(); rt.mark(1);
       context.emit('response', mainDocument(200, 'fine'));
       await rt.at(0, { isPassive: true });
       rt.done();`,
    );
    const nav = lines(result.stdout).find((line) => line.startsWith('::nav '));
    expect(nav).toMatch(
      /^::nav \{"step":1,"tab":1,"status":200,"method":"GET","url":"https:\/\/h\.test\/login","ms":\d+\}$/u,
    );
    expect(existsSync(runDir)).toBe(true);
  });
});
