import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig } from '../../support/input-scenario.ts';
import { startInputRig } from '../../support/input-scenario.ts';

// The step is due early, the element it targets appears long after: a lead
// that waits for the element would print the marker far past its offset.
const STEP_OFFSET_MS = 600;
const ATTACH_DELAY_MS = 1500;
const MARKER_TOLERANCE_MS = 100;
const FAILURE_DELAY_MS = 250;
const ABORT_BOUND_MS = 150;
const RECORDED = { BROWSER_RECORDER_TIMING: 'recorded' };

const LATE_ELEMENTS = `
  <div id="late-list" style="position:absolute;left:900px;top:100px;width:300px;height:120px;overflow:auto">
    <div style="height:1600px">List</div>
  </div>
  <button id="late-button" style="position:absolute;left:900px;top:300px"
    onclick="this.dataset.clicks = String(Number(this.dataset.clicks ?? '0') + 1)">Late</button>
  <input id="late-field" style="position:absolute;left:900px;top:400px" />`;

const PLANS = {
  scroll: `rt.scroll(page, [page.locator('#late-list')], [0, 400])`,
  click: `rt.click(page.locator('#late-button'))`,
  fill: `rt.fill(page.locator('#late-field'), 'late value')`,
  // A field a click or Tab just focused: the lead clears it instead of
  // clicking into it, and the field is not there yet.
  focusedFill: `rt.fill(page.locator('#late-field'), 'late value', { isFocused: true })`,
} as const;

// What the action after the marker leaves behind once the element is there:
// the marker on its offset is only half of the step.
const OUTCOMES = {
  scroll: {
    read: `page.locator('#late-list').evaluate((element) => String(element.scrollTop))`,
    expected: '400',
  },
  click: {
    read: `page.locator('#late-button').evaluate((element) => element.dataset.clicks ?? '0')`,
    expected: '1',
  },
  fill: {
    read: `page.locator('#late-field').inputValue()`,
    expected: 'late value',
  },
  focusedFill: {
    read: `page.locator('#late-field').inputValue()`,
    expected: 'late value',
  },
} as const;

type PlanName = keyof typeof PLANS;
const PLAN_NAMES = Object.keys(PLANS) as PlanName[];

function markerOf(lines: readonly string[]): number {
  const line = lines.find((entry) => entry.startsWith('::step 0 '));
  return Number(line?.split(' ')[2] ?? Number.NaN);
}

describe('human input leads against targets that appear late', () => {
  let rig: InputRig;

  beforeAll(async () => {
    rig = await startInputRig();
  });
  afterAll(async () => {
    await rig.close();
  });

  function scenario(plan: PlanName, extra = '', afterStep = ''): string {
    const base = JSON.stringify(rig.server.urlFor('input-log.html'));
    const html = JSON.stringify(LATE_ELEMENTS);
    return `await page.goto(${base});
      await page.evaluate(([markup, delay]) => {
        setTimeout(() => document.body.insertAdjacentHTML('beforeend', markup), delay);
      }, [${html}, ${String(ATTACH_DELAY_MS)}]);
      ${extra}
      await step(${PLANS[plan]}, ${String(STEP_OFFSET_MS)});${afterStep}`;
  }

  describe.each(PLAN_NAMES)('a late %s target', (plan) => {
    it('keeps the step marker on its offset, and the action after it still happens', async () => {
      const outcome = `
        console.log('outcome ' + await ${OUTCOMES[plan].read});`;

      const { lines } = await rig.run(scenario(plan, '', outcome), RECORDED);

      const lateBy = markerOf(lines) - STEP_OFFSET_MS;
      expect(lateBy).toBeGreaterThanOrEqual(0);
      expect(lateBy).toBeLessThanOrEqual(MARKER_TOLERANCE_MS);
      expect(lines).toContain(`outcome ${OUTCOMES[plan].expected}`);
    });

    it('aborts the step at once when the replay fails during the lead', async () => {
      const failure = `
        let failedAt = 0;
        setTimeout(() => {
          failedAt = performance.now();
          rt.fail(new Error('blocked by probe'));
        }, ${String(FAILURE_DELAY_MS)});
        const aborted = () => console.log('aborted ' + Math.round(performance.now() - failedAt));`;
      const body = scenario(plan, failure).replace(
        /await step\((.*)\);$/u,
        'await step($1).catch(aborted);',
      );

      const { lines } = await rig.run(body, RECORDED);

      const line = lines.find((entry) => entry.startsWith('aborted '));
      expect(line).toBeDefined();
      expect(Number(line?.split(' ')[1])).toBeLessThanOrEqual(ABORT_BOUND_MS);
    });
  });
});
