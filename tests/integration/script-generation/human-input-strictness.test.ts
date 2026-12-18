import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig } from '../../support/input-scenario.ts';
import { humanEnv, startInputRig } from '../../support/input-scenario.ts';

const SECRET = 'p@ss€word-7';
const CLICK_TIMEOUT_MS = 1500;
const DEFAULT_TIMEOUT_MS = 1500;
const VANISH_AFTER_MS = 1800;
// Far enough past the end for the ticks to chain into the page.
const PAST_END_PX = 900;

interface Positions {
  readonly window: readonly number[];
  readonly list: number;
}

describe('human input keeps the strict actions it always had', () => {
  let rig: InputRig;

  beforeAll(async () => {
    rig = await startInputRig();
  });
  afterAll(async () => {
    await rig.close();
  });

  const wheelPage = (body: string): string =>
    `await page.goto(${JSON.stringify(rig.server.urlFor('input-log-wheel.html'))});\n${body}`;
  const logPage = (body: string): string =>
    `await page.goto(${JSON.stringify(rig.server.urlFor('input-log.html'))});\n${body}`;

  it.each([
    ['human', humanEnv('7')],
    ['recorded', { BROWSER_RECORDER_TIMING: 'recorded' }],
  ])(
    'prints no typed value when a strict fill fails on a disabled field (%s mode)',
    async (_mode, env) => {
      // Patchright's error for a fill that times out lists the call, value
      // included, in its call log.
      const { output, lines } = await rig.run(
        logPage(`
          page.setDefaultTimeout(${String(DEFAULT_TIMEOUT_MS)});
          await page.locator('#secret').evaluate((field) => { field.disabled = true; });
          try {
            await step(rt.fill(page.locator('#secret'), ${JSON.stringify(SECRET)}));
          } catch (error) {
            await rt.fail(error);
          }`),
        env,
      );

      expect(lines.find((line) => line.startsWith('::error '))).toMatch(
        /Timeout \d+ms exceeded/u,
      );
      expect(output).not.toContain(SECRET);
    },
  );

  it('fails a click on a covered target with the strict timeout, however well it approached', async () => {
    const { lines } = await rig.run(
      wheelPage(
        `await step(rt.click(page.locator('#covered'), { timeout: ${String(CLICK_TIMEOUT_MS)} }));
         console.log('clicked');`,
      ),
    );

    expect(lines).not.toContain('clicked');
    expect(lines.find((line) => line.startsWith('failed: '))).toContain(
      `Timeout ${String(CLICK_TIMEOUT_MS)}ms exceeded`,
    );
  });

  it('wheels a list to its very end without scrolling the page behind it', async () => {
    const { events } = await rig.run(
      wheelPage(`
        const end = await page.locator('#list').evaluate((el) => el.scrollHeight - el.clientHeight);
        await step(rt.scroll(page, [page.locator('#list')], [0, end]));
        await page.locator('#report').click();
        console.log('end ' + end);`),
    );

    const positions = JSON.parse(
      events.find((event) => event.kind === 'positions')?.detail ?? '{}',
    ) as Positions;
    const kinds = events.map((event) => event.kind);
    expect(kinds).toContain('wheel');
    expect(positions.list).toBeGreaterThan(0);
    expect(positions.window).toStrictEqual([0, 0]);
  });

  it.each([
    ['human', humanEnv('7')],
    ['recorded', { BROWSER_RECORDER_TIMING: 'recorded' }],
  ])(
    'leaves the page behind a list alone when the goal is past the end of the list (%s mode)',
    async (_mode, env) => {
      const { events } = await rig.run(
        wheelPage(`
          const end = await page.locator('#list').evaluate((el) => el.scrollHeight - el.clientHeight);
          await step(rt.scroll(page, [page.locator('#list')], [0, end + ${String(PAST_END_PX)}]), 5000);
          await page.locator('#report').click();
          console.log('end ' + end);`),
        env,
      );

      const positions = JSON.parse(
        events.find((event) => event.kind === 'positions')?.detail ?? '{}',
      ) as Positions;
      expect(positions.window).toStrictEqual([0, 0]);
      expect(positions.list).toBeGreaterThan(0);
    },
  );

  describe('a typed secret', () => {
    const runDirs: string[] = [];

    function runDir(): string {
      const directory = mkdtempSync(path.join(tmpdir(), 'input-evidence-'));
      runDirs.push(directory);
      return directory;
    }

    afterAll(() => {
      for (const directory of runDirs) {
        rmSync(directory, { recursive: true, force: true });
      }
    });

    it('is in no evidence file and no output of a replay that fails afterwards', async () => {
      const evidence = runDir();

      const { output } = await rig.run(
        logPage(`
          await step(rt.fill(page.locator('#secret'), ${JSON.stringify(SECRET)}));
          await rt.fail(new Error('replay failed'));`),
        { ...humanEnv('7'), BROWSER_RECORDER_RUN_DIR: evidence },
      );

      const files = readdirSync(evidence);
      expect(files.some((file) => file.endsWith('.html'))).toBe(true);
      for (const file of files.filter((name) => name.endsWith('.html'))) {
        expect(readFileSync(path.join(evidence, file), 'utf8')).not.toContain(
          SECRET,
        );
      }
      expect(output).toContain('::evidence');
      expect(output).not.toContain(SECRET);
    });

    it('is in no output when typing it fails because the field went away', async () => {
      const { output } = await rig.run(
        logPage(`
          page.setDefaultTimeout(${String(DEFAULT_TIMEOUT_MS)});
          setTimeout(() => page.evaluate(() => document.querySelector('#secret')?.remove()), ${String(VANISH_AFTER_MS)});
          await step(rt.fill(page.locator('#secret'), ${JSON.stringify(SECRET)}));`),
      );

      expect(output).toContain('failed: ');
      expect(output).not.toContain(SECRET);
      expect(output).not.toContain('p@ss');
    });
  });
});
