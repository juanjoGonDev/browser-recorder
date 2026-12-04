import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAppServices } from '../../../src/composition/create-app-services.ts';
import type { ComposedServices } from '../../../src/composition/create-app-services.ts';
import {
  createProductionDeps,
  resolveProductionPaths,
} from '../../../src/composition/create-production-services.ts';
import { startPatchrightSession } from '../../../src/recording-capture/adapters/patchright-browser-session.ts';
import { createPerformanceClock } from '../../../src/recording-capture/adapters/performance-clock.ts';
import type { BrowserLauncher } from '../../../src/recording-capture/application/ports/browser-launcher.ts';
import { BUNDLED_CHOICE } from '../../support/browser-fixtures.ts';
import { IN_PAGE_BUNDLE_PATH } from '../../support/build-in-page-bundle.ts';
import { createMemoryKeyStore } from '../../support/memory-certificate-vault.ts';
import {
  startMtlsServer,
  startPlainTlsServer,
} from '../../support/mtls-server.ts';
import type { TestTlsServer } from '../../support/mtls-server.ts';
import {
  launchPersistent,
  type PersistentBrowser,
} from '../../support/persistent-context.ts';
import { removeDirSync } from '../../support/remove-dir.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const WAIT = { timeout: 10_000, interval: 50 };
/**
 * Under load Chromium sometimes ends the client-certificate handshake with a
 * socket error instead of the client-auth error, which is not a certificate
 * request by design; the start page is then loaded again. A broken detector
 * reports on no attempt, so this cannot hide a regression.
 */
const MAX_ATTEMPTS = 3;

describe('client certificate request notice against a mutual-TLS server (headless)', () => {
  let mtls: TestTlsServer;
  let plain: TestTlsServer;
  let scratch = '';
  let services: ComposedServices;
  const browsers: PersistentBrowser[] = [];

  /** The real session over a headless context that trusts the test CA. */
  const launcher: BrowserLauncher = {
    async launch(options) {
      const browser = await launchPersistent({
        isHeadless: true,
        shouldIgnoreHttpsErrors: true,
      });
      browsers.push(browser);
      return startPatchrightSession({
        context: browser.context,
        clock: createPerformanceClock(),
        inPageScriptPath: IN_PAGE_BUNDLE_PATH,
        startUrl: options.startUrl,
      });
    },
  };

  const fileOf = (slug: string): string =>
    readFileSync(path.join(scratch, slug, 'recording.json'), 'utf8');

  async function waitForSavedRequest(slug: string, url: string): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await vi.waitFor(() => {
          expect(fileOf(slug)).toContain('certificateRequests');
        }, WAIT);
        return;
      } catch (error) {
        if (attempt >= MAX_ATTEMPTS) throw error;
        const page = browsers.at(-1)?.context.pages().at(0);
        await page?.goto(url).catch(() => undefined);
      }
    }
  }

  beforeAll(async () => {
    mtls = await startMtlsServer({
      maxVersion: 'TLSv1.2',
      shouldLingerOnClose: true,
    });
    plain = await startPlainTlsServer();
    scratch = createScratchDir('mtls-notice-');
    services = createAppServices(
      createProductionDeps({
        paths: {
          ...resolveProductionPaths(import.meta.url),
          recordingsRoot: scratch,
          inPageScriptPath: IN_PAGE_BUNDLE_PATH,
          appDataRoot: path.join(scratch, 'app-data'),
        },
        isHeadless: true,
        launcher,
        keyStore: createMemoryKeyStore(),
      }),
    );
  });

  afterAll(async () => {
    await services.persistActiveRecording();
    await Promise.all(browsers.map((browser) => browser.dispose()));
    await mtls.close();
    await plain.close();
    removeDirSync(scratch);
  });

  it('stores and returns the origin of a site that requires a certificate', async () => {
    const startUrl = `${mtls.origin}/`;
    const live = await services.recording.start({
      name: 'Needs certificate',
      startUrl,
      browser: BUNDLED_CHOICE,
    });
    await waitForSavedRequest('needs-certificate', startUrl);
    await expect(live.stop()).resolves.toEqual({
      certificateRequests: [mtls.origin],
    });
    const saved = JSON.parse(fileOf('needs-certificate')) as {
      certificateRequests: string[];
      schemaVersion: number;
    };
    expect(saved.certificateRequests).toEqual([mtls.origin]);
    expect(saved.schemaVersion).toBe(2);
    expect(mtls.accepted).toEqual([]);
  });

  it('writes no key for a server that asks for no certificate', async () => {
    const live = await services.recording.start({
      name: 'Plain site',
      startUrl: `${plain.origin}/`,
      browser: BUNDLED_CHOICE,
    });
    const page = browsers.at(-1)?.context.pages().at(0);
    if (page === undefined) throw new Error('the recording opened no page');
    await page.waitForLoadState('load');
    await page.waitForTimeout(500);
    await expect(live.stop()).resolves.toEqual({ certificateRequests: [] });
    expect(fileOf('plain-site')).not.toContain('certificateRequests');
  });
});
