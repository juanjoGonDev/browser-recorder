import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig } from '../../support/input-scenario.ts';
import { humanEnv, startInputRig } from '../../support/input-scenario.ts';

// A one-time code field submits itself on its last key: the page navigates,
// or removes the field. A plain fill passes there, so the typed fill must
// count as done too instead of failing at the closing strict fill.
const FILL_OFFSET_MS = 2500;
const NEXT_OFFSET_MS = 3000;
const MARKER_TOLERANCE_MS = 100;
const STRICT_TIMEOUT_MS = 3000;
const CODE = '123456';
const MODES = [
  ['recorded', { BROWSER_RECORDER_TIMING: 'recorded' }],
  ['human', humanEnv('7')],
] as const;

function markerOf(lines: readonly string[], index: number): number {
  const line = lines.find((entry) =>
    entry.startsWith(`::step ${String(index)} `),
  );
  return Number(line?.split(' ')[2] ?? Number.NaN);
}

describe('human typing into a field that submits itself on its last key', () => {
  let rig: InputRig;

  beforeAll(async () => {
    rig = await startInputRig();
  });
  afterAll(async () => {
    await rig.close();
  });

  const opening = (): string => `
    context.setDefaultTimeout(${String(STRICT_TIMEOUT_MS)});
    await page.goto(${JSON.stringify(rig.server.urlFor('self-submitting-code.html'))});`;

  describe.each(MODES)('in %s mode', (mode, env) => {
    it('counts the fill as done when the page removes the field, and the next step stays on its offset', async () => {
      const { lines } = await rig.run(
        `${opening()}
        await step(rt.fill(page.locator('#vanishes'), ${JSON.stringify(CODE)}), ${String(FILL_OFFSET_MS)});
        console.log('fields left ' + await page.locator('#vanishes').count());
        await step(rt.click(page.locator('#next')), ${String(NEXT_OFFSET_MS)});
        console.log('finished');`,
        env,
      );

      expect(lines.filter((line) => line.startsWith('failed: '))).toStrictEqual(
        [],
      );
      expect(lines).toContain('fields left 0');
      expect(lines).toContain('finished');
      if (mode === 'recorded') {
        expect(markerOf(lines, 1)).toBeGreaterThanOrEqual(NEXT_OFFSET_MS);
        expect(markerOf(lines, 1)).toBeLessThanOrEqual(
          NEXT_OFFSET_MS + MARKER_TOLERANCE_MS,
        );
      }
    }, 60_000);

    it('counts the fill as done when the page navigates away', async () => {
      const { lines } = await rig.run(
        `${opening()}
        await step(rt.fill(page.locator('#leaves'), ${JSON.stringify(CODE)}), ${String(FILL_OFFSET_MS)});
        await page.waitForURL('**/nav-b.html');
        console.log('landed on ' + new URL(page.url()).pathname);`,
        env,
      );

      expect(lines.filter((line) => line.startsWith('failed: '))).toStrictEqual(
        [],
      );
      expect(lines).toContain('landed on /nav-b.html');
    }, 60_000);
  });
});
