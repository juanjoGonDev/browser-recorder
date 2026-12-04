import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import path from 'node:path';
import { chromium } from 'patchright';
import type { Browser, BrowserContext, Page } from 'patchright';
import {
  afterAll,
  beforeAll,
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';

import type { BlockSite } from '../../support/block-site.ts';
import { startBlockSite } from '../../support/block-site.ts';
import { traceSessions } from '../../support/cdp-trace.ts';
import { loadEvidencePrelude } from '../../support/load-evidence-prelude.ts';
import type { EvidenceContext } from '../../support/load-evidence-prelude.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const DOCTYPE = '<!doctype html>';
// A screenshot is best effort and times out under machine load, so the test
// that needs one tries a bounded number of times, each in a fresh folder.
const SCREENSHOT_ATTEMPTS = 5;

describe('evidence capture against a real headless browser', () => {
  let site: BlockSite;
  let browser: Browser;
  let context: BrowserContext;
  let sent: string[];
  let runDir: string;
  let scratch: string;

  beforeAll(async () => {
    site = await startBlockSite();
    browser = await chromium.launch({ headless: true });
    scratch = createScratchDir('evidence-capture-');
  });

  afterAll(async () => {
    await browser.close();
    await site.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  beforeEach(async () => {
    context = await browser.newContext();
    sent = traceSessions(context);
    runDir = mkdtempSync(path.join(scratch, 'run-'));
  });

  afterEach(async () => {
    await context.close();
  });

  async function capture(directory: string | undefined): Promise<string[]> {
    const printed: string[] = [];
    const prelude = loadEvidencePrelude();
    const fake = context as unknown as EvidenceContext;
    const tabs = prelude.createTabs(fake);
    tabs.start();
    await prelude
      .createEvidence(fake, {
        tabs,
        runDir: directory,
        print: (line) => printed.push(line),
      })
      .capture();
    return printed;
  }

  async function captureScreenshot(): Promise<{
    printed: string[];
    directory: string;
  }> {
    let attempt = { printed: [] as string[], directory: runDir };
    for (let tries = 0; tries < SCREENSHOT_ATTEMPTS; tries += 1) {
      const directory = mkdtempSync(path.join(scratch, 'shot-'));
      attempt = { printed: await capture(directory), directory };
      if (existsSync(path.join(directory, 'page-1.png'))) break;
    }
    return attempt;
  }

  async function open(route: string): Promise<Page> {
    const page = await context.newPage();
    await page.goto(site.urlFor(route));
    return page;
  }

  it('sends only the three DevTools methods, never Runtime or Console', async () => {
    await open('/ok');
    await capture(runDir);
    expect(sent).toStrictEqual([
      'Page.captureScreenshot',
      'DOM.getDocument',
      'DOM.getOuterHTML',
    ]);
    expect(sent.some((method) => /^(?:Runtime|Console)\./u.test(method))).toBe(
      false,
    );
  });

  it('keeps the doctype in the html of the document node', async () => {
    await open('/ok');
    await capture(runDir);
    const html = readFileSync(path.join(runDir, 'page-1.html'), 'utf8');
    expect(html.toLowerCase().startsWith(DOCTYPE)).toBe(true);
    expect(html).toContain('<h1>Welcome</h1>');
  });

  it('writes a real png and only the files of the run directory', async () => {
    await open('/ok');
    const { printed, directory } = await captureScreenshot();
    const png = readFileSync(path.join(directory, 'page-1.png'));
    expect(png.subarray(0, PNG_SIGNATURE.length)).toStrictEqual(PNG_SIGNATURE);
    expect(readdirSync(directory).sort()).toStrictEqual([
      'page-1.html',
      'page-1.png',
    ]);
    expect(printed).toStrictEqual([
      '::evidence {"tab":1,"screenshot":"page-1.png","html":"page-1.html","isHtmlTruncated":false}',
    ]);
  });

  it('does not touch the page: no mutation, no inline style, no value change', async () => {
    const page = await open('/mutations');
    await capture(runDir);
    const state = await page.evaluate(() => {
      const field = document.getElementById('field') as HTMLInputElement;
      return {
        mutations: window.name,
        style: field.getAttribute('style'),
        value: field.value,
      };
    });
    expect(state).toStrictEqual({
      mutations: 'mutations:0',
      style: null,
      value: 'x',
    });
  });

  it('has a probe that does see a mutation, so the check above can fail', async () => {
    const page = await open('/mutations');
    await page.evaluate(() => {
      document.body.append(document.createElement('hr'));
    });
    await expect
      .poll(() => page.evaluate(() => window.name))
      .toBe('mutations:1');
  });

  it('captures a background tab as well as the foreground one', async () => {
    await open('/ok');
    await open('/mutations');
    const printed = await capture(runDir);
    expect(printed).toHaveLength(2);
    for (const name of ['page-1.png', 'page-2.png']) {
      const png = readFileSync(path.join(runDir, name));
      expect(png.subarray(0, PNG_SIGNATURE.length)).toStrictEqual(
        PNG_SIGNATURE,
      );
    }
  });

  it('opens no session and writes nothing without a usable run directory', async () => {
    await open('/ok');
    expect(await capture(undefined)).toStrictEqual([]);
    expect(await capture(path.join(runDir, 'missing'))).toStrictEqual([]);
    expect(sent).toStrictEqual([]);
    expect(readdirSync(runDir)).toStrictEqual([]);
  });
});
