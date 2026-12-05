import { describe, expect, it } from 'vitest';

import { originAndPath } from '../../../src/script-generation/domain/origin-and-path.ts';
import { scriptPrelude } from '../../../src/script-generation/domain/script-prelude.ts';
import { runNodeModule } from '../../support/run-node-module.ts';

const QUIET_WINDOW_MS = 60;
const SETTLE_CAP_MS = 300;
const REQUEST_MS = 120;
const NAVIGATION_TIMEOUT_MS = 200;

const FAKES = String.raw`
import { EventEmitter } from 'node:events';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const context = new EventEmitter();
const rt = createRuntime(context, {
  navigationTimeoutMs: ${String(NAVIGATION_TIMEOUT_MS)},
  quietWindowMs: ${String(QUIET_WINDOW_MS)},
  settleCapMs: ${String(SETTLE_CAP_MS)},
  settlePollMs: 10,
});
const loadStates = [];
function fakePage(initialUrl) {
  const page = new EventEmitter();
  const main = { currentUrl: initialUrl, url() { return this.currentUrl; } };
  page.mainFrame = () => main;
  page.waitForLoadState = async (state) => { loadStates.push(state); };
  page.navigate = (url) => { main.currentUrl = url; page.emit('framenavigated', main); };
  page.navigateChildFrame = (url) => {
    page.emit('framenavigated', { url: () => url });
  };
  return page;
}
const request = (url) => ({ url: () => url });
const attempt = (promise) =>
  promise.then(() => 'resolved', (error) => error.message);
`;

function run(body: string) {
  return runNodeModule(`${scriptPrelude}\n${FAKES}\n${body}\n`);
}

async function outcome(body: string): Promise<string> {
  const result = await run(body);
  // Step markers are protocol noise here: only the script's own output counts.
  return result.stdout
    .split('\n')
    .filter((line) => !line.startsWith('::step '))
    .join('\n')
    .trim();
}

const SITE = 'https://site.test/app';

describe('src/script-generation/domain/settle-prelude.ts navigation', () => {
  it('resolves for a reload of the same URL committed after the action', async () => {
    const text = await outcome(`
      const page = fakePage('${SITE}?tab=1');
      rt.start(); context.emit('page', page);
      await rt.at(0);
      setTimeout(() => page.navigate('${SITE}?tab=1'), 30);
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));
      console.log(loadStates.join());`);
    expect(text).toBe('resolved\nload');
  });

  it('resolves for a navigation to another path and ignores other paths', async () => {
    const text = await outcome(`
      const page = fakePage('${SITE}');
      rt.start(); context.emit('page', page);
      await rt.at(0);
      setTimeout(() => page.navigate('https://site.test/elsewhere'), 20);
      setTimeout(() => page.navigate('https://site.test/next'), 50);
      console.log(await attempt(rt.waitForNavigation(page, 'https://site.test/next')));`);
    expect(text).toBe('resolved');
  });

  it('never lets a navigation older than the action satisfy the wait', async () => {
    const text = await outcome(`
      const page = fakePage('${SITE}');
      rt.start(); context.emit('page', page);
      page.navigate('${SITE}');
      await rt.at(0); rt.mark(4);
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));`);
    expect(text).toBe(
      'Timed out waiting for the navigation of step 4 to ' + SITE,
    );
  });

  it('does not miss a navigation that commits right after the action', async () => {
    const text = await outcome(`
      const page = fakePage('${SITE}');
      rt.start(); context.emit('page', page);
      await rt.at(0);
      page.navigate('${SITE}');
      await sleep(40);
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));`);
    expect(text).toBe('resolved');
  });

  it('consumes a navigation so a second wait needs a new one', async () => {
    const text = await outcome(`
      const page = fakePage('${SITE}');
      rt.start(); context.emit('page', page);
      await rt.at(0);
      page.navigate('${SITE}');
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));
      rt.mark(9);
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));`);
    expect(text).toBe(
      'resolved\nTimed out waiting for the navigation of step 9 to ' + SITE,
    );
  });

  it('re-arms on each action but not on a follow-up', async () => {
    const text = await outcome(`
      const page = fakePage('${SITE}');
      rt.start(); context.emit('page', page);
      await rt.at(0);
      page.navigate('${SITE}');
      await rt.at(0, { isFollowUp: true });
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));
      await rt.at(0);
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));`);
    expect(text.split('\n')[0]).toBe('resolved');
    expect(text.split('\n')[1]).toContain('Timed out');
  });

  it('does not re-arm on a passive step, so a late hop already committed still resolves', async () => {
    const text = await outcome(`
      const page = fakePage('${SITE}');
      rt.start(); context.emit('page', page);
      await rt.at(0);
      page.navigate('${SITE}');
      await rt.at(0, { isPassive: true });
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));`);
    expect(text).toBe('resolved');
  });

  it('still re-arms on a step that is neither passive nor a follow-up', async () => {
    const text = await outcome(`
      const page = fakePage('${SITE}');
      rt.start(); context.emit('page', page);
      await rt.at(0);
      page.navigate('${SITE}');
      await rt.at(0, { isPassive: false });
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));`);
    expect(text).toContain('Timed out');
  });

  it('keeps the arm of the last navigating step across several passive steps', async () => {
    const text = await outcome(`
      const page = fakePage('${SITE}');
      rt.start(); context.emit('page', page);
      await rt.at(0);
      page.navigate('${SITE}');
      await rt.at(0, { isPassive: true });
      await rt.at(0, { isPassive: true });
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));
      await rt.at(0);
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));`);
    expect(text.split('\n')[0]).toBe('resolved');
    expect(text.split('\n')[1]).toContain('Timed out');
  });

  it('arms an input step only when its action runs, after the approach', async () => {
    const text = await outcome(`
      const page = fakePage('${SITE}');
      rt.start(); context.emit('page', page);
      const click = rt.click({ click: async () => {} });
      await rt.at(0, { input: click });
      page.navigate('${SITE}');
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));
      await click.perform();
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));`);
    expect(text.split('\n')[0]).toBe('resolved');
    expect(text.split('\n')[1]).toContain('Timed out');
  });

  it('never arms a passive input step', async () => {
    const text = await outcome(`
      const page = fakePage('${SITE}');
      rt.start(); context.emit('page', page);
      await rt.at(0);
      page.navigate('${SITE}');
      const hover = rt.hover({ hover: async () => {} });
      await rt.at(0, { isPassive: true, input: hover });
      await hover.perform();
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));`);
    expect(text).toBe('resolved');
  });

  describe('path parameters', () => {
    const loginUrl = 'https://idp.test/sso/login';

    // The recorded pattern may still carry a session id (an old recording).
    it.each([
      ['another session id', `${loginUrl};jsessionid=NEW`],
      ['no session id', loginUrl],
      ['a parameter on an earlier segment', 'https://idp.test/sso;v=2/login'],
    ])('matches a live URL with %s', async (_name, live) => {
      const text = await outcome(`
        const page = fakePage('${SITE}');
        rt.start(); context.emit('page', page);
        await rt.at(0);
        setTimeout(() => page.navigate('${live}?next=1'), 20);
        console.log(await attempt(rt.waitForNavigation(page, '${loginUrl};jsessionid=OLD')));`);
      expect(text).toBe('resolved');
    });

    it('still ignores a different path, with or without parameters', async () => {
      const text = await outcome(`
        const page = fakePage('${SITE}');
        rt.start(); context.emit('page', page);
        await rt.at(0);
        setTimeout(() => page.navigate('https://idp.test/sso/logout;jsessionid=OLD'), 20);
        console.log(await attempt(rt.waitForNavigation(page, '${loginUrl};jsessionid=OLD')));`);
      expect(text).toContain('Timed out');
    });

    it('compares the same way the recording side renders a pattern', async () => {
      const urls = [
        'https://idp.test/a;x=1/b;y=2;z=3?q=a;b#f;g',
        'https://idp.test/;x=1',
        'https://idp.test',
        'not a url;x=1',
        'https://idp.test/a%3Bb/c',
      ];
      const results = await Promise.all(
        urls.map(async (url) => {
          const result = await run(
            `console.log(JSON.stringify(originAndPath(${JSON.stringify(url)})));`,
          );
          return JSON.parse(
            result.stdout.trim().split('\n').at(-1) ?? '""',
          ) as string;
        }),
      );

      expect(results).toStrictEqual(urls.map((url) => originAndPath(url)));
    });
  });

  describe('arming per page', () => {
    // page1 redirects itself, and an action in page2 replays after it.
    it('lets an action on another page leave a hop that page started on its own visible', async () => {
      const text = await outcome(`
        const first = fakePage('${SITE}');
        const second = fakePage('https://other.test/');
        rt.start(); context.emit('page', first); context.emit('page', second);
        await rt.at(0, { page: first });
        first.navigate('https://site.test/next');
        await rt.at(0, { page: second });
        console.log(await attempt(rt.waitForNavigation(first, 'https://site.test/next')));`);
      expect(text).toBe('resolved');
    });

    it('still hides a hop that happened before an action on that same page', async () => {
      const text = await outcome(`
        const first = fakePage('${SITE}');
        rt.start(); context.emit('page', first);
        await rt.at(0, { page: first });
        first.navigate('https://site.test/next');
        await rt.at(0, { page: first });
        console.log(await attempt(rt.waitForNavigation(first, 'https://site.test/next')));`);
      expect(text).toContain('Timed out');
    });

    it('keeps a hop that page already made when a tab the person opened comes next', async () => {
      const text = await outcome(`
        const first = fakePage('${SITE}');
        rt.start(); context.emit('page', first);
        await rt.at(0, { page: first });
        first.navigate('https://site.test/next');
        await rt.at(100, { isPassive: true });
        console.log(await attempt(rt.waitForNavigation(first, 'https://site.test/next')));`);
      expect(text).toBe('resolved');
    });

    it('arms only the page of an input step, when its action runs', async () => {
      const text = await outcome(`
        const first = fakePage('${SITE}');
        const second = fakePage('https://other.test/');
        rt.start(); context.emit('page', first); context.emit('page', second);
        const click = rt.click({ click: async () => {} });
        await rt.at(0, { page: second, input: click });
        first.navigate('https://site.test/next');
        await click.perform();
        console.log(await attempt(rt.waitForNavigation(first, 'https://site.test/next')));`);
      expect(text).toBe('resolved');
    });

    it('arms every page for an action that names none', async () => {
      const text = await outcome(`
        const first = fakePage('${SITE}');
        rt.start(); context.emit('page', first);
        first.navigate('https://site.test/next');
        await rt.at(0);
        console.log(await attempt(rt.waitForNavigation(first, 'https://site.test/next')));`);
      expect(text).toContain('Timed out');
    });
  });

  it('ignores navigations of child frames', async () => {
    const text = await outcome(`
      const page = fakePage('${SITE}');
      rt.start(); context.emit('page', page);
      await rt.at(0);
      page.navigateChildFrame('${SITE}');
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));`);
    expect(text).toContain('Timed out waiting for the navigation');
  });

  it('tracks the pages that already exist when the script starts', async () => {
    const text = await outcome(`
      const page = fakePage('${SITE}');
      context.pages = () => [page];
      rt.start();
      await rt.at(0);
      page.navigate('${SITE}');
      console.log(await attempt(rt.waitForNavigation(page, '${SITE}')));`);
    expect(text).toBe('resolved');
  });
});

describe('src/script-generation/domain/settle-prelude.ts settle', () => {
  it('waits one quiet window when nothing is in flight', async () => {
    const text = await outcome(`
      rt.start();
      const before = performance.now();
      const result = await rt.settle();
      console.log(JSON.stringify({ result, took: performance.now() - before }));`);
    const { result, took } = JSON.parse(text) as {
      result: unknown;
      took: number;
    };
    expect(result).toStrictEqual({ isQuiet: true, pendingCount: 0 });
    expect(took).toBeGreaterThanOrEqual(QUIET_WINDOW_MS);
    expect(took).toBeLessThan(SETTLE_CAP_MS);
  });

  it('waits for a pending request plus the quiet window, and stops well before its cap', async () => {
    // Measured against the instant the request finished, on the clock the
    // settle itself uses, so the load of the machine cannot move the result.
    // The cap counts from the start of the settle, and the request finishes
    // about REQUEST_MS later: a settle that ends past the cap minus that waited
    // for the cap, not for the quiet window.
    const text = await outcome(`
      rt.start();
      const pending = request('https://site.test/api');
      context.emit('request', pending);
      let finishedAt = 0;
      setTimeout(() => {
        finishedAt = performance.now();
        context.emit('requestfinished', pending);
      }, ${String(REQUEST_MS)});
      const result = await rt.settle();
      console.log(JSON.stringify({ result, finishedAt, afterFinish: performance.now() - finishedAt }));`);
    const { result, finishedAt, afterFinish } = JSON.parse(text) as {
      result: unknown;
      finishedAt: number;
      afterFinish: number;
    };
    expect(result).toStrictEqual({ isQuiet: true, pendingCount: 0 });
    expect(finishedAt).toBeGreaterThan(0);
    expect(afterFinish).toBeGreaterThanOrEqual(QUIET_WINDOW_MS);
    expect(afterFinish).toBeLessThan(SETTLE_CAP_MS - REQUEST_MS);
  });

  it('counts a failed request as finished', async () => {
    const text = await outcome(`
      rt.start();
      const pending = request('https://site.test/api');
      context.emit('request', pending);
      setTimeout(() => context.emit('requestfailed', pending), 50);
      console.log(JSON.stringify(await rt.settle()));`);
    expect(JSON.parse(text)).toStrictEqual({ isQuiet: true, pendingCount: 0 });
  });

  it('stops at the cap with a count-only warning when a request never ends', async () => {
    const result = await run(`
      rt.start();
      context.emit('request', request('https://site.test/secret?token=abc'));
      const before = performance.now();
      const outcomeOfSettle = await rt.settle();
      console.log('took ' + Math.round(performance.now() - before));
      console.log(JSON.stringify(outcomeOfSettle));`);
    const lines = result.stdout.trim().split('\n');
    const tookMs = Number(lines[1].replace('took ', ''));
    expect(lines[0]).toBe(
      '::warn "Stopped waiting for the network after 0.3 s; 1 request was still in flight"',
    );
    expect(tookMs).toBeGreaterThanOrEqual(SETTLE_CAP_MS);
    expect(tookMs).toBeLessThan(SETTLE_CAP_MS + 150);
    expect(JSON.parse(lines[2])).toStrictEqual({
      isQuiet: false,
      pendingCount: 1,
    });
    expect(result.stdout).not.toContain('token');
  });

  it('pluralizes the count of requests still in flight', async () => {
    const result = await run(`
      rt.start();
      context.emit('request', request('https://site.test/a'));
      context.emit('request', request('https://site.test/b'));
      await rt.settle();`);
    expect(result.stdout).toContain('2 requests were still in flight');
  });

  it('ignores data and blob requests', async () => {
    const text = await outcome(`
      rt.start();
      context.emit('request', request('data:text/plain,hello'));
      context.emit('request', request('blob:https://site.test/1234'));
      console.log(JSON.stringify(await rt.settle()));`);
    expect(JSON.parse(text)).toStrictEqual({ isQuiet: true, pendingCount: 0 });
  });

  it('counts requests of every page of the context, popups included', async () => {
    const text = await outcome(`
      rt.start();
      const popup = fakePage('https://popup.test/');
      context.emit('page', popup);
      context.emit('request', request('https://popup.test/poll'));
      console.log(JSON.stringify(await rt.settle()));`);
    expect(JSON.parse(text.split('\n').at(-1) ?? '')).toStrictEqual({
      isQuiet: false,
      pendingCount: 1,
    });
  });

  it('does not wait for websockets', async () => {
    const result = await run(`
      rt.start();
      context.emit('websocket', { url: () => 'wss://site.test/socket' });
      console.log(JSON.stringify(await rt.settle()));`);
    expect(result.stdout.trim()).toBe('{"isQuiet":true,"pendingCount":0}');
  });
});
