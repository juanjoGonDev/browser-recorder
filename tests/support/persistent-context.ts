import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'patchright';
import type { BrowserContext } from 'patchright';
import { removeDir } from './remove-dir.ts';

export interface PersistentBrowser {
  readonly context: BrowserContext;
  /** The temporary user data directory the browser runs on. */
  readonly userDataDir: string;
  /** Closes the context and deletes its directory; safe to call twice. */
  readonly dispose: () => Promise<void>;
}

export interface PersistentOptions {
  /** Headless unless a test explicitly needs a headed browser. */
  readonly isHeadless?: boolean;
  readonly args?: readonly string[];
  readonly viewport?: { width: number; height: number } | null;
  /**
   * Trusts the test CA's server certificates. Test-only: the product's launch
   * options never set it.
   */
  readonly shouldIgnoreHttpsErrors?: boolean;
}

/**
 * A persistent Chromium context the way the recorder launches it, on a fresh
 * temporary profile directory. Tests start sessions on top of it.
 */
export async function launchPersistent(
  options: PersistentOptions = {},
): Promise<PersistentBrowser> {
  const userDataDir = await mkdtemp(join(tmpdir(), 'br-test-profile-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: options.isHeadless ?? true,
    viewport: options.viewport ?? { width: 1280, height: 800 },
    ...(options.args === undefined ? {} : { args: [...options.args] }),
    ...(options.shouldIgnoreHttpsErrors === true
      ? { ignoreHTTPSErrors: true }
      : {}),
  });
  return {
    context,
    userDataDir,
    async dispose() {
      await context.close().catch(() => undefined);
      await removeDir(userDataDir);
    },
  };
}
