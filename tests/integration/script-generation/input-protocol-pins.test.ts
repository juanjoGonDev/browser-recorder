import { chromium } from 'patchright';
import type { Browser, BrowserContext, CDPSession, Page } from 'patchright';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { traceSessions } from '../../support/cdp-trace.ts';
import type { FixtureServer } from '../../support/fixture-server.ts';
import { startFixtureServer } from '../../support/fixture-server.ts';
import { loadScrollPrelude } from '../../support/load-scroll-prelude.ts';
import type { FakeScrollContext } from '../../support/load-scroll-prelude.ts';

interface LayoutMetrics {
  readonly cssLayoutViewport: {
    readonly clientWidth: number;
    readonly clientHeight: number;
  };
}

type Listener = (event: unknown) => void;
interface EventSource {
  on(event: string, listener: Listener): void;
}

// What Runtime or Console would deliver to a session that enabled them.
const FORBIDDEN_DOMAIN_EVENTS = [
  'Runtime.executionContextCreated',
  'Runtime.consoleAPICalled',
  'Console.messageAdded',
];
// The control: an event of a domain a test may enable, to prove that the
// watcher sees what a session is sent.
const CONTROL_EVENT = 'Page.frameNavigated';
const SETTLE_MS = 700;
const EVENT_WAIT_MS = 300;
const PANEL_TARGET_Y = 500;
const WHEEL_DELTA_Y = 300;
const PANEL_POINT = { x: 200, y: 760 };
const OUTSIDE_OFFSET_X = 600;
const ELEMENT_TIMEOUT_MS = 2000;
const TRIAL_OFFSET = { x: 30, y: 20 };
const MAX_BORDER_SHIFT_PX = 3;
const EMULATED = { width: 777, height: 555 };

describe('protocol assumptions behind human input simulation', () => {
  let server: FixtureServer;
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  let sent: string[];

  beforeAll(async () => {
    server = await startFixtureServer();
    browser = await chromium.launch({ headless: true });
  });

  afterAll(async () => {
    await browser.close();
    await server.close();
  });

  beforeEach(async () => {
    server.clearReports();
    context = await browser.newContext({ viewport: null });
    sent = traceSessions(context);
    page = await context.newPage();
    await page.goto(server.urlFor('input-log.html'));
  });

  /** A session that records every Runtime or Console event it is sent. */
  async function watchDomains(): Promise<{
    session: CDPSession;
    events: string[];
  }> {
    const session = await context.newCDPSession(page);
    const events: string[] = [];
    for (const name of [...FORBIDDEN_DOMAIN_EVENTS, CONTROL_EVENT]) {
      (session as unknown as EventSource).on(name, () => events.push(name));
    }
    return { session, events };
  }

  /** Makes the page create a fresh execution context and log to the console. */
  async function provokeContexts(): Promise<void> {
    await page.reload();
    await page.evaluate(() => {
      console.log('provoke');
    }, undefined);
    await page.waitForTimeout(EVENT_WAIT_MS);
  }

  async function readLayoutMetrics(
    session: CDPSession,
  ): Promise<LayoutMetrics> {
    return await session.send('Page.getLayoutMetrics');
  }

  describe('Page.getLayoutMetrics', () => {
    it('reads the visible area with viewport null and enables neither Runtime nor Console', async () => {
      const { session, events } = await watchDomains();

      const metrics = await readLayoutMetrics(session);
      await provokeContexts();

      expect(metrics.cssLayoutViewport.clientWidth).toBeGreaterThan(0);
      expect(metrics.cssLayoutViewport.clientHeight).toBeGreaterThan(0);
      expect(sent).toStrictEqual(['Page.getLayoutMetrics']);
      expect(events).not.toContain('Runtime.executionContextCreated');
      expect(events.filter((name) => name !== CONTROL_EVENT)).toStrictEqual([]);
    });

    it('sees the events of a domain that is enabled (the control)', async () => {
      const { session, events } = await watchDomains();

      await session.send('Page.enable');
      await provokeContexts();

      expect(events).toContain(CONTROL_EVENT);
    });

    it('follows an emulated viewport', async () => {
      await page.setViewportSize(EMULATED);
      const session = await context.newCDPSession(page);

      const metrics = await readLayoutMetrics(session);

      expect(metrics.cssLayoutViewport.clientWidth).toBe(EMULATED.width);
      expect(metrics.cssLayoutViewport.clientHeight).toBe(EMULATED.height);
    });
  });

  describe('a trial click with a position', () => {
    it('sends no input event and delivers no Runtime or Console event to a session', async () => {
      const { events } = await watchDomains();

      await page
        .locator('#target')
        .click({ trial: true, position: TRIAL_OFFSET });
      await page.waitForTimeout(EVENT_WAIT_MS);

      const inputs = server
        .reports()
        .filter((line) => /^(click|down|up)\|/u.test(line));
      expect(inputs).toStrictEqual([]);
      expect(events).not.toContain('Runtime.executionContextCreated');
      expect(events.filter((name) => name !== CONTROL_EVENT)).toStrictEqual([]);
      expect(sent).toStrictEqual([]);
    });

    it('still clicks for real near that position without the trial', async () => {
      const box = await page.locator('#target').boundingBox();
      const x = (box?.x ?? 0) + TRIAL_OFFSET.x;
      const y = (box?.y ?? 0) + TRIAL_OFFSET.y;

      await page.locator('#target').click({ position: TRIAL_OFFSET });

      const clicks = server
        .reports()
        .filter((line) => line.startsWith('click|'));
      expect(clicks).toHaveLength(1);
      const [clickX = 0, clickY = 0] = (clicks[0] ?? '')
        .split('|')[2]
        .split(',')
        .map(Number);
      // The position counts from the padding box, so a border shifts it.
      expect(clickX - x).toBeGreaterThanOrEqual(0);
      expect(clickX - x).toBeLessThanOrEqual(MAX_BORDER_SHIFT_PX);
      expect(clickY - y).toBeGreaterThanOrEqual(0);
      expect(clickY - y).toBeLessThanOrEqual(MAX_BORDER_SHIFT_PX);
    });
  });

  describe('a smooth wheel followed by an isolated-world scrollTo', () => {
    const scrollTop = (): Promise<number> =>
      page.locator('#panel').evaluate((element) => element.scrollTop);

    async function scrollToExactly(): Promise<void> {
      const scrolling = loadScrollPrelude().createScrolling(
        context as unknown as FakeScrollContext,
        { elementTimeoutMs: ELEMENT_TIMEOUT_MS },
      );
      await scrolling.scrollTo(
        page,
        [page.locator('#panel')],
        [0, PANEL_TARGET_Y],
      );
    }

    it('ends exactly on the target even while the wheel animation runs', async () => {
      await page.mouse.move(PANEL_POINT.x, PANEL_POINT.y);
      await page.mouse.wheel(0, WHEEL_DELTA_Y);

      await scrollToExactly();
      await page.waitForTimeout(SETTLE_MS);

      expect(await scrollTop()).toBe(PANEL_TARGET_Y);
    });

    it('ends exactly on the target when the wheel never reached the panel', async () => {
      await page.mouse.move(PANEL_POINT.x + OUTSIDE_OFFSET_X, PANEL_POINT.y);
      await page.mouse.wheel(0, WHEEL_DELTA_Y);
      await page.waitForTimeout(SETTLE_MS);
      expect(await scrollTop()).toBe(0);

      await scrollToExactly();
      await page.waitForTimeout(SETTLE_MS);

      expect(await scrollTop()).toBe(PANEL_TARGET_Y);
    });
  });
});
