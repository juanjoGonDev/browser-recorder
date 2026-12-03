import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startPatchrightSession } from '../../../src/recording-capture/adapters/patchright-browser-session.ts';
import type {
  BrowserSession,
  SessionSignal,
} from '../../../src/recording-capture/application/ports/browser-launcher.ts';
import { IN_PAGE_BUNDLE_PATH } from '../../support/build-in-page-bundle.ts';
import { createFakeClock } from '../../support/fake-clock.ts';
import {
  startMtlsServer,
  startPlainTlsServer,
} from '../../support/mtls-server.ts';
import type { TestTlsServer } from '../../support/mtls-server.ts';
import {
  launchPersistent,
  type PersistentBrowser,
} from '../../support/persistent-context.ts';

type Requested = Extract<SessionSignal, { kind: 'certificate-requested' }>;

const SETTLE_TIMEOUT_MS = 8000;
const POLL_INTERVAL_MS = 25;
/** How long a failure may take to surface before nothing is assumed. */
const QUIET_PERIOD_MS = 500;
/** A port nothing listens on: the connection is refused, not a certificate failure. */
const REFUSED_ORIGIN = 'https://127.0.0.1:9';

describe('src/recording-capture/adapters/patchright-browser-session.ts client certificate requests', () => {
  let mtls: TestTlsServer;
  let plain: TestTlsServer;
  const browsers: PersistentBrowser[] = [];
  const sessions: BrowserSession[] = [];

  beforeAll(async () => {
    mtls = await startMtlsServer();
    plain = await startPlainTlsServer({
      '/with-script': `<!doctype html><title>t</title><script src="${mtls.origin}/lib.js"></script><p>page</p>`,
      '/with-popup': `<!doctype html><title>t</title><a id="open" href="#" onclick="window.open('${mtls.origin}/popup');return false">open</a>`,
      '/with-refused': `<!doctype html><title>t</title><script src="${REFUSED_ORIGIN}/lib.js"></script>`,
    });
  });

  afterAll(async () => {
    await Promise.all(sessions.map((session) => session.close()));
    await Promise.all(browsers.map((browser) => browser.dispose()));
    await mtls.close();
    await plain.close();
  });

  async function record(startUrl: string) {
    const browser = await launchPersistent({ shouldIgnoreHttpsErrors: true });
    browsers.push(browser);
    const session = await startPatchrightSession({
      context: browser.context,
      clock: createFakeClock(1000),
      inPageScriptPath: IN_PAGE_BUNDLE_PATH,
      startUrl,
    });
    sessions.push(session);
    const signals: SessionSignal[] = [];
    session.onSignal((signal) => signals.push(signal));
    const requested = (): Requested[] =>
      signals.filter(
        (signal): signal is Requested =>
          signal.kind === 'certificate-requested',
      );
    return { browser, signals, requested };
  }

  async function waitForOrigin(
    requested: () => Requested[],
    origin: string,
  ): Promise<void> {
    await vi.waitFor(
      () => {
        if (!requested().some((signal) => signal.origin === origin)) {
          throw new Error(`waiting for ${origin}`);
        }
      },
      { timeout: SETTLE_TIMEOUT_MS, interval: POLL_INTERVAL_MS },
    );
  }

  it('reports the origin of a start page that requires a certificate', async () => {
    const { requested } = await record(`${mtls.origin}/`);
    await waitForOrigin(requested, mtls.origin);
    expect(requested().map((signal) => signal.origin)).toContain(mtls.origin);
  });

  it('reports a subresource of a page that needs no certificate', async () => {
    const { requested } = await record(`${plain.origin}/with-script`);
    await waitForOrigin(requested, mtls.origin);
    expect(new Set(requested().map((signal) => signal.origin))).toEqual(
      new Set([mtls.origin]),
    );
  });

  it('reports a popup that requires a certificate', async () => {
    const { browser, requested } = await record(`${plain.origin}/with-popup`);
    await browser.context.pages()[0]?.locator('#open').click();
    await waitForOrigin(requested, mtls.origin);
    expect(requested().map((signal) => signal.origin)).toContain(mtls.origin);
  });

  it('reports nothing for a server that asks for no certificate', async () => {
    const { browser, requested } = await record(`${plain.origin}/`);
    await browser.context.pages()[0]?.waitForLoadState('load');
    await browser.context.pages()[0]?.waitForTimeout(QUIET_PERIOD_MS);
    expect(requested()).toEqual([]);
  });

  it('reports nothing for a request that fails for another reason', async () => {
    const { browser, requested } = await record(`${plain.origin}/with-refused`);
    await browser.context.pages()[0]?.waitForLoadState('load');
    await browser.context.pages()[0]?.waitForTimeout(QUIET_PERIOD_MS);
    expect(requested()).toEqual([]);
  });
});
