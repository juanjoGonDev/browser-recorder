import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig } from '../../support/input-scenario.ts';
import { startInputRig } from '../../support/input-scenario.ts';

// A busy page makes the first measure of a click wait, so the approach does
// not fit its window: the step stops waiting for it at its offset, and the
// rest of the approach runs on after the marker. The measure is held until the
// marker is passed, so the rest exists whatever the speed of the runner. The
// replay fails from that rest (as a block page would), and the strict click
// must then never happen.
const WINDOW_MS = 1500;
const LANDING_WAIT_MS = 500;
const RUNS = 3;
const RECORDED = { BROWSER_RECORDER_TIMING: 'recorded' };
const PRESS_EVENTS = new Set(['down', 'up', 'click']);

describe('human input when the replay fails during the rest of a cut lead', () => {
  let rig: InputRig;

  beforeAll(async () => {
    rig = await startInputRig();
  });
  afterAll(async () => {
    await rig.close();
  });

  const scenario = (): string => `
    const startedAt = performance.now();
    await page.goto(${JSON.stringify(rig.server.urlFor('input-log.html'))});
    let isAfterMarker = false;
    let hasFailed = false;
    const failInLeftover = () => {
      if (!isAfterMarker || hasFailed) return;
      hasFailed = true;
      console.log('failure raised in the leftover');
      rt.fail(new Error('blocked during the leftover'));
    };
    let openMarker;
    const markerPassed = new Promise((resolve) => { openMarker = resolve; });
    const move = page.mouse.move.bind(page.mouse);
    page.mouse.move = (...args) => {
      failInLeftover();
      return move(...args);
    };
    const target = page.locator('#target');
    const click = target.click.bind(target);
    target.click = (options = {}) => {
      if (options.trial) failInLeftover();
      else console.log('strict click ' + (hasFailed ? 'after' : 'before') + ' the failure');
      return click(options);
    };
    const measure = target.boundingBox.bind(target);
    target.boundingBox = async (options) => {
      await markerPassed;
      failInLeftover();
      return measure(options);
    };
    const plan = rt.click(target);
    await rt.at(Math.round(performance.now() - startedAt) + ${String(WINDOW_MS)}, { input: plan });
    isAfterMarker = true;
    rt.mark(0);
    openMarker();
    try {
      await plan.perform();
      console.log('performed');
    } catch (error) {
      // The browser stays open a while, so a click already sent still lands.
      await new Promise((resolve) => setTimeout(resolve, ${String(LANDING_WAIT_MS)}));
      throw error;
    }`;

  it('sends no press and no click after the failure, and the step does not act', async () => {
    for (let run = 0; run < RUNS; run += 1) {
      const { lines, events } = await rig.run(scenario(), RECORDED);

      expect(lines).toContain('failure raised in the leftover');
      expect(lines.some((line) => line.startsWith('::error '))).toBe(true);
      expect(
        lines.filter((line) => line.startsWith('strict click ')),
      ).toStrictEqual([]);
      expect(lines).not.toContain('performed');
      expect(
        events.filter((event) => PRESS_EVENTS.has(event.kind)),
      ).toStrictEqual([]);
    }
  }, 90_000);
});
