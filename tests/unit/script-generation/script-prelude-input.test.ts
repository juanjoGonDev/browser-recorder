import { describe, expect, it } from 'vitest';

import { scriptPrelude } from '../../../src/script-generation/domain/script-prelude.ts';
import { F5_PAGE } from '../../support/block-pages.ts';
import { runNodeModule } from '../../support/run-node-module.ts';

const FAR_OFFSET_MS = 60_000;
const BLOCK_AFTER_MS = 300;
const SLOW_BODY_MS = 150;
const LEAD_OFFSET_MS = 300;
const LEAD_END_MARGIN_MS = 25;
const ABORT_BOUND_MS = 200;
const LONG_VALUE = 'x'.repeat(30);
const HUMAN_ENV = {
  BROWSER_RECORDER_TIMING: 'human',
  BROWSER_RECORDER_HUMAN_DELAY: '1-2',
};

/** A runtime on a fake context, and a field that takes keys without delay. */
const FAKES = String.raw`
import { EventEmitter } from 'node:events';
const context = new EventEmitter();
const page = new EventEmitter();
page.isClosed = () => false;
page.mainFrame = () => ({ url: () => 'about:blank' });
page.waitForLoadState = async () => {};
context.pages = () => [page];
context.newCDPSession = async () => ({ send: async () => ({}), detach: async () => {} });
const rt = createRuntime(context, { close: async () => {} });
const field = {
  inputValue: async () => '',
  fill: async () => {},
  click: async () => {},
  pressSequentially: async () => {},
};
const mainDocument = (status, body) => ({
  url: () => 'https://h.test/login',
  status: () => status,
  headers: () => ({ 'content-type': 'text/html' }),
  body: async () => Buffer.from(body),
  request: () => ({
    isNavigationRequest: () => true,
    method: () => 'GET',
    frame: () => ({ parentFrame: () => null, page: () => page }),
  }),
});
const blockAfter = (ms) => setTimeout(() => {
  globalThis.blockedAt = performance.now();
  context.emit('response', mainDocument(429, 'slow down'));
}, ms);
`;

function run(body: string, env?: Record<string, string>) {
  return runNodeModule(`${scriptPrelude}\n${FAKES}\n${body}\n`, { env });
}

const linesOf = (stdout: string): string[] =>
  stdout.split('\n').filter((line) => line !== '');

const abortedAfter = (lines: readonly string[]): number =>
  Number(lines.find((line) => line.startsWith('aborted '))?.split(' ')[1]);

describe('src/script-generation/domain/script-prelude.ts input steps', () => {
  it('does not start a lead on a page whose body is still being checked, and never leads on a block', async () => {
    const result = await run(
      `rt.start(); rt.mark(0);
       const slow = mainDocument(200, ${JSON.stringify(F5_PAGE)});
       slow.body = async () => { await new Promise((r) => setTimeout(r, ${String(SLOW_BODY_MS)})); return Buffer.from(${JSON.stringify(F5_PAGE)}); };
       context.emit('response', slow);
       const plan = { setArming() {}, lead: async () => console.log('led') };
       try { await rt.at(${String(FAR_OFFSET_MS)}, { input: plan }); console.log('acted'); } catch (error) { console.log('stopped ' + error.message); }`,
    );

    const lines = linesOf(result.stdout);
    expect(lines).not.toContain('led');
    expect(lines).not.toContain('acted');
    expect(lines.find((line) => line.startsWith('stopped '))).toContain(
      'Blocked by F5',
    );
  });

  it('hands the lead a deadline that ends the lead margin before the offset', async () => {
    const result = await run(
      `const before = performance.now();
       rt.start();
       const after = performance.now();
       const plan = { setArming() {}, lead: async (deadline) => console.log('deadline ' + (deadline - before) + ' ' + (deadline - after)) };
       await rt.at(${String(LEAD_OFFSET_MS)}, { input: plan });`,
    );

    const [early = '', late = ''] =
      linesOf(result.stdout)
        .find((line) => line.startsWith('deadline '))
        ?.split(' ')
        .slice(1) ?? [];
    const startedAfterMs =
      Number(early) - (LEAD_OFFSET_MS - LEAD_END_MARGIN_MS);
    const startedBeforeMs =
      Number(late) - (LEAD_OFFSET_MS - LEAD_END_MARGIN_MS);
    expect(startedAfterMs).toBeGreaterThanOrEqual(0);
    expect(startedBeforeMs).toBeLessThanOrEqual(0);
  });

  it('leads when the document is clean, once the check is done', async () => {
    const result = await run(
      `rt.start(); rt.mark(0);
       context.emit('response', mainDocument(200, 'fine'));
       const plan = { setArming() {}, lead: async () => console.log('led') };
       await rt.at(0, { input: plan });
       console.log('acted');`,
    );

    expect(linesOf(result.stdout)).toStrictEqual(
      expect.arrayContaining(['led', 'acted']),
    );
  });

  describe('a block while a fill types', () => {
    const typeAndBlock = (offsetMs: number): string => `
      rt.start();
      blockAfter(${String(BLOCK_AFTER_MS)});
      const plan = rt.fill(field, ${JSON.stringify(LONG_VALUE)}, { isFocused: true });
      try {
        await rt.at(${String(offsetMs)}, { input: plan });
        rt.mark(1);
        await plan.perform();
        console.log('typed');
      } catch (error) {
        console.log('aborted ' + Math.round(performance.now() - globalThis.blockedAt));
      }`;

    it('aborts at once in recorded mode, before the marker, and blames the step it came from', async () => {
      const result = await run(`rt.mark(0);${typeAndBlock(FAR_OFFSET_MS)}`);

      const lines = linesOf(result.stdout);
      expect(abortedAfter(lines)).toBeLessThan(ABORT_BOUND_MS);
      expect(lines.some((line) => line.startsWith('::step 1 '))).toBe(false);
      expect(lines.find((line) => line.startsWith('::error '))).toMatch(
        /^::error 0 "Blocked/u,
      );
    });

    it('names no step when the lead of the first step is the one that was running', async () => {
      const result = await run(typeAndBlock(FAR_OFFSET_MS));

      const lines = linesOf(result.stdout);
      expect(abortedAfter(lines)).toBeLessThan(ABORT_BOUND_MS);
      expect(lines.find((line) => line.startsWith('::error '))).toMatch(
        /^::error - "Blocked/u,
      );
    });

    it('aborts at once in human mode, after the marker, and blames its own step', async () => {
      const result = await run(typeAndBlock(0), HUMAN_ENV);

      const lines = linesOf(result.stdout);
      expect(abortedAfter(lines)).toBeLessThan(ABORT_BOUND_MS);
      expect(lines.some((line) => line.startsWith('::step 1 '))).toBe(true);
      expect(lines.find((line) => line.startsWith('::error '))).toMatch(
        /^::error 1 "Blocked/u,
      );
    });
  });
});
