import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig } from '../../support/input-scenario.ts';
import { startInputRig } from '../../support/input-scenario.ts';

// A plain drag (no time for an approach) ends on bookkeeping about the drop
// zone. A page that removes the zone on the drop must not make that bookkeeping
// hold the next step: it has to stay on its offset.
const FIRST_OFFSET_MS = 2000;
const DRAG_OFFSET_MS = 2030;
const NEXT_OFFSET_MS = 2400;
const MARKER_TOLERANCE_MS = 100;
const RUNS = 3;
const RECORDED = { BROWSER_RECORDER_TIMING: 'recorded' };

const REMOVE_ZONE_ON_DROP = `await page.evaluate(() => {
  document.addEventListener('mousedown', (event) => {
    if (event.target.id !== 'source') return;
    document.addEventListener('mouseup', () => document.querySelector('#drop')?.remove(), { capture: true, once: true });
  }, true);
});`;

function markerOf(lines: readonly string[], index: number): number {
  const line = lines.find((entry) =>
    entry.startsWith(`::step ${String(index)} `),
  );
  return Number(line?.split(' ')[2] ?? Number.NaN);
}

describe('human input after a plain drag whose drop zone the page removes', () => {
  let rig: InputRig;

  beforeAll(async () => {
    rig = await startInputRig();
  });
  afterAll(async () => {
    await rig.close();
  });

  const scenario = (setup: string): string => `
    await page.goto(${JSON.stringify(rig.server.urlFor('input-log.html'))});
    ${setup}
    await step(rt.click(page.locator('#target')), ${String(FIRST_OFFSET_MS)});
    await step(rt.drag(page.locator('#source'), page.locator('#drop'), { nextOffsetMs: ${String(NEXT_OFFSET_MS)} }), ${String(DRAG_OFFSET_MS)});
    await step(rt.click(page.locator('#target')), ${String(NEXT_OFFSET_MS)});
    rt.done();`;

  it.each(['removed', 'kept'])(
    'keeps the next step within the tolerance when the drop zone is %s',
    async (zone) => {
      for (let run = 0; run < RUNS; run += 1) {
        const { lines } = await rig.run(
          scenario(zone === 'removed' ? REMOVE_ZONE_ON_DROP : ''),
          RECORDED,
        );

        expect(lines.some((line) => line.startsWith('failed: '))).toBe(false);
        expect(markerOf(lines, 2)).toBeGreaterThanOrEqual(NEXT_OFFSET_MS);
        expect(markerOf(lines, 2)).toBeLessThanOrEqual(
          NEXT_OFFSET_MS + MARKER_TOLERANCE_MS,
        );
      }
    },
    90_000,
  );
});
