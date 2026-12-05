import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig } from '../../support/input-scenario.ts';
import { startInputRig } from '../../support/input-scenario.ts';

// A plain drag (no time for an approach) ends on bookkeeping about the drop
// zone. A page that removes the zone on the drop must not make that bookkeeping
// hold the next step: it has to stay on its offset. The strict dragTo itself is
// the browser's own time, not simulation, so the tolerance is measured from
// the later of the next offset and the end of the dragTo: on a slow runner the
// dragTo alone ran past the next offset (macOS CI).
const FIRST_OFFSET_MS = 2000;
const DRAG_OFFSET_MS = 2030;
const NEXT_OFFSET_MS = 2400;
const MARKER_TOLERANCE_MS = 100;
const RUNS = 3;
const RECORDED = { BROWSER_RECORDER_TIMING: 'recorded' };
// A drop handler this slow makes the strict dragTo end past the next offset,
// as a loaded runner does.
const SLOW_DROP_MS = 500;
// What the step after a late dragTo may add: no lookup, only the runtime's own
// calls. The bookkeeping used to wait its whole 50 ms bound for a removed zone.
const AFTER_LATE_DRAG_MS = 30;

const REMOVE_ZONE_ON_DROP = `await page.evaluate(() => {
  document.addEventListener('mousedown', (event) => {
    if (event.target.id !== 'source') return;
    document.addEventListener('mouseup', () => document.querySelector('#drop')?.remove(), { capture: true, once: true });
  }, true);
});`;

const SLOW_DROP = `await page.evaluate((ms) => {
  document.querySelector('#source').addEventListener('mousedown', () => {
    const end = performance.now() + ms;
    while (performance.now() < end);
  });
}, ${String(SLOW_DROP_MS)});`;

function markerOf(lines: readonly string[], index: number): number {
  const line = lines.find((entry) =>
    entry.startsWith(`::step ${String(index)} `),
  );
  return Number(line?.split(' ')[2] ?? Number.NaN);
}

const draggedAt = (lines: readonly string[]): number =>
  Number(
    lines.find((line) => line.startsWith('dragged '))?.split(' ')[1] ??
      Number.NaN,
  );

describe('human input after a plain drag whose drop zone the page removes', () => {
  let rig: InputRig;

  beforeAll(async () => {
    rig = await startInputRig();
  });
  afterAll(async () => {
    await rig.close();
  });

  // The scenario starts right after the runtime does, so its clock and the
  // markers' clock agree to well under a millisecond.
  const scenario = (setup: string): string => `
    const scenarioStart = performance.now();
    await page.goto(${JSON.stringify(rig.server.urlFor('input-log.html'))});
    ${setup}
    const source = page.locator('#source');
    const dragTo = source.dragTo.bind(source);
    source.dragTo = async (...args) => {
      await dragTo(...args);
      console.log('dragged ' + (performance.now() - scenarioStart));
    };
    await step(rt.click(page.locator('#target')), ${String(FIRST_OFFSET_MS)});
    await step(rt.drag(source, page.locator('#drop'), { nextOffsetMs: ${String(NEXT_OFFSET_MS)} }), ${String(DRAG_OFFSET_MS)});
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
        const due = Math.max(NEXT_OFFSET_MS, draggedAt(lines));

        expect(lines.some((line) => line.startsWith('failed: '))).toBe(false);
        expect(markerOf(lines, 2)).toBeGreaterThanOrEqual(NEXT_OFFSET_MS);
        expect(markerOf(lines, 2)).toBeLessThanOrEqual(
          due + MARKER_TOLERANCE_MS,
        );
      }
    },
    90_000,
  );

  it('adds no lookup to the next step when the strict drag itself ended past its offset', async () => {
    const { lines } = await rig.run(
      scenario(`${REMOVE_ZONE_ON_DROP}\n${SLOW_DROP}`),
      RECORDED,
    );

    expect(draggedAt(lines)).toBeGreaterThan(NEXT_OFFSET_MS);
    expect(markerOf(lines, 2) - draggedAt(lines)).toBeLessThanOrEqual(
      AFTER_LATE_DRAG_MS,
    );
  });
});
