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
/** Attempts before a socket error in place of the client-auth error is a failure. */
const MAX_ATTEMPTS = 3;
const CLIENT_AUTH_ERRORS = [
  'net::ERR_BAD_SSL_CLIENT_AUTH_CERT',
  'net::ERR_SSL_CLIENT_AUTH_CERT_NEEDED',
];

/** A retrigger cancels the request still in flight: neither outcome. */
const IGNORED_ERRORS = [...CLIENT_AUTH_ERRORS, 'net::ERR_ABORTED'];

/** A logged failure (`url errorText`) of the origin that is neither a client-auth error nor ignored. */
function isOtherFailureOf(origin: string, failure: string): boolean {
  if (!failure.startsWith(`${origin}/`)) return false;
  return !IGNORED_ERRORS.some((error) => failure.endsWith(error));
}
/** How long a failure may take to surface before nothing is assumed. */
const QUIET_PERIOD_MS = 500;
/** Chromium blocks port 9 (`net::ERR_UNSAFE_PORT`): a failure that is not a certificate request. */
const BLOCKED_PORT_ORIGIN = 'https://127.0.0.1:9';

describe('src/recording-capture/adapters/patchright-browser-session.ts client certificate requests', () => {
  let mtls: TestTlsServer;
  let plain: TestTlsServer;
  const browsers: PersistentBrowser[] = [];
  const sessions: BrowserSession[] = [];

  beforeAll(async () => {
    mtls = await startMtlsServer({
      maxVersion: 'TLSv1.2',
      shouldLingerOnClose: true,
    });
    plain = await startPlainTlsServer({
      '/with-script': `<!doctype html><title>t</title><script src="${mtls.origin}/lib.js"></script><p>page</p>`,
      '/with-popup': `<!doctype html><title>t</title><a id="open" href="#" onclick="window.open('${mtls.origin}/popup');return false">open</a>`,
      '/with-blocked-port': `<!doctype html><title>t</title><script src="${BLOCKED_PORT_ORIGIN}/lib.js"></script>`,
    });
  });

  afterAll(async () => {
    await Promise.all(sessions.map((session) => session.close()));
    await Promise.all(browsers.map((browser) => browser.dispose()));
    await mtls.close();
    await plain.close();
  });

  function firstPage(browser: PersistentBrowser) {
    const page = browser.context.pages().at(0);
    if (page === undefined) throw new Error('the recording opened no page');
    return page;
  }

  async function record(startUrl: string) {
    const browser = await launchPersistent({ shouldIgnoreHttpsErrors: true });
    browsers.push(browser);
    // Before the session navigates, so a failed start page is in the message.
    const failures: string[] = [];
    browser.context.on('requestfailed', (request) => {
      failures.push(
        `${request.url()} ${request.failure()?.errorText ?? 'no error text'}`,
      );
    });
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
    return { browser, signals, requested, failures };
  }

  type Recorded = Pick<
    Awaited<ReturnType<typeof record>>,
    'requested' | 'failures'
  >;

  /** Resolves once the origin was reported, or failed with another error. */
  function settle(recorded: Recorded, origin: string): Promise<boolean> {
    return vi.waitFor(
      () => {
        if (recorded.requested().some((signal) => signal.origin === origin))
          return true;
        const isOtherFailure = recorded.failures.some((failure) =>
          isOtherFailureOf(origin, failure),
        );
        if (isOtherFailure) return false;
        throw new Error(
          `waiting for ${origin}; failed requests: [${recorded.failures.join(', ')}]; ` +
            `server TLS errors: [${mtls.tlsClientErrors.join(', ')}]`,
        );
      },
      { timeout: SETTLE_TIMEOUT_MS, interval: POLL_INTERVAL_MS },
    );
  }

  /**
   * Under load Chromium sometimes ends the client-certificate handshake with a
   * socket error (seen: `net::ERR_SOCKET_NOT_CONNECTED`) instead of the
   * client-auth error, and that is not a certificate request by design. Such an
   * attempt is triggered again. A broken detector reports on no attempt, so
   * this cannot hide a regression.
   */
  async function waitForOrigin(
    recorded: Recorded,
    origin: string,
    retrigger: () => Promise<unknown>,
  ): Promise<void> {
    const seen: string[] = [];
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      if (await settle(recorded, origin)) return;
      seen.push(...recorded.failures.splice(0));
      await retrigger().catch(() => undefined);
    }
    throw new Error(
      `${origin} failed ${String(MAX_ATTEMPTS)} times without a client-auth error; ` +
        `failed requests: [${seen.join(', ')}]; ` +
        `server TLS errors: [${mtls.tlsClientErrors.join(', ')}]`,
    );
  }

  it('reports the origin of a start page that requires a certificate', async () => {
    const startUrl = `${mtls.origin}/`;
    const recorded = await record(startUrl);
    const { browser, requested } = recorded;
    await waitForOrigin(recorded, mtls.origin, () =>
      firstPage(browser).goto(startUrl),
    );
    expect(requested().map((signal) => signal.origin)).toContain(mtls.origin);
  });

  it('reports a subresource of a page that needs no certificate', async () => {
    const recorded = await record(`${plain.origin}/with-script`);
    const { browser, requested } = recorded;
    await waitForOrigin(recorded, mtls.origin, () =>
      firstPage(browser).reload(),
    );
    expect(new Set(requested().map((signal) => signal.origin))).toEqual(
      new Set([mtls.origin]),
    );
  });

  it('reports a popup that requires a certificate', async () => {
    const recorded = await record(`${plain.origin}/with-popup`);
    const { browser, requested } = recorded;
    const openPopup = () => firstPage(browser).locator('#open').click();
    await openPopup();
    await waitForOrigin(recorded, mtls.origin, openPopup);
    expect(requested().map((signal) => signal.origin)).toContain(mtls.origin);
  });

  it('reports nothing for a server that asks for no certificate', async () => {
    const { browser, requested } = await record(`${plain.origin}/`);
    const page = firstPage(browser);
    await page.waitForLoadState('load');
    await page.waitForTimeout(QUIET_PERIOD_MS);
    expect(requested()).toEqual([]);
  });

  it('reports nothing for a request that fails for another reason', async () => {
    const { browser, requested } = await record(
      `${plain.origin}/with-blocked-port`,
    );
    const page = firstPage(browser);
    await page.waitForLoadState('load');
    await page.waitForTimeout(QUIET_PERIOD_MS);
    expect(requested()).toEqual([]);
  });
});
