import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig } from '../../support/input-scenario.ts';
import { humanEnv, startInputRig } from '../../support/input-scenario.ts';

// A page that swaps its content when a list reaches a position removes the
// list the replay is scrolling. The step after the scroll must still run on its
// offset (the element timeout of the rig is 2 s, far above the tolerance).
const GOAL_PX = 517;
const SCROLL_OFFSET_MS = 1500;
const NEXT_OFFSET_MS = 2500;
const MARKER_TOLERANCE_MS = 100;
const RECORDED = { BROWSER_RECORDER_TIMING: 'recorded' };

const COUNT_CLICKS = `await page.locator('#report').evaluate((button) => {
    button.addEventListener('click', () => {
      button.dataset.clicks = String(Number(button.dataset.clicks ?? '0') + 1);
    });
  });`;

// The page removes the list as soon as it reaches the goal. With `isWheelHeld`
// it also refuses the last wheel tick, so only the exact scrollTo reaches it.
function vanishing(isWheelHeld: boolean): string {
  return `await page.locator('#list').evaluate((list, [goal, isHeld]) => {
    if (isHeld) {
      list.addEventListener('wheel', (event) => {
        if (list.scrollTop + event.deltaY >= goal) event.preventDefault();
      }, { passive: false });
    }
    list.addEventListener('scroll', () => {
      if (list.scrollTop === goal) list.remove();
    });
  }, [${String(GOAL_PX)}, ${String(isWheelHeld)}]);
  ${COUNT_CLICKS}`;
}

// The page applies the tick that reaches the goal this long after it came: the
// ticks end 115 ms before the step's offset, and the settle reads up to 25 ms
// before it, so the tick lands after the settle and before the step's marker,
// as on a loaded runner (macOS CI).
const LATE_TICK_MS = 100;
const LATE_GOAL_TICK = `await page.locator('#list').evaluate((list, [goal, lateMs]) => {
    list.addEventListener('wheel', (event) => {
      if (list.scrollTop + event.deltaY < goal) return;
      event.preventDefault();
      setTimeout(() => { list.scrollTop = goal; }, lateMs);
    }, { passive: false });
  }, [${String(GOAL_PX)}, ${String(LATE_TICK_MS)}]);`;

const clicksOf = (lines: readonly string[]): string | undefined =>
  lines.find((line) => line.startsWith('clicks '))?.split(' ')[1];

function markerOf(lines: readonly string[], index: number): number {
  const line = lines.find((entry) =>
    entry.startsWith(`::step ${String(index)} `),
  );
  return Number(line?.split(' ')[2] ?? Number.NaN);
}

describe('human input scrolls against a list that the page removes', () => {
  let rig: InputRig;

  beforeAll(async () => {
    rig = await startInputRig();
  });
  afterAll(async () => {
    await rig.close();
  });

  const scenario = (setup: string): string => `
    await page.goto(${JSON.stringify(rig.server.urlFor('input-log-wheel.html'))});
    ${setup}
    await step(rt.scroll(page, [page.locator('#list')], [0, ${String(GOAL_PX)}]), ${String(SCROLL_OFFSET_MS)});
    await step(rt.click(page.locator('#report')), ${String(NEXT_OFFSET_MS)});
    console.log('clicks ' + await page.locator('#report').getAttribute('data-clicks'));
    rt.done();`;

  describe('removed after the exact scrollTo (the read-back finds nothing)', () => {
    it('keeps the next step on its offset in recorded mode', async () => {
      const { lines } = await rig.run(scenario(vanishing(true)), RECORDED);

      expect(markerOf(lines, 1)).toBeGreaterThanOrEqual(NEXT_OFFSET_MS);
      expect(markerOf(lines, 1)).toBeLessThanOrEqual(
        NEXT_OFFSET_MS + MARKER_TOLERANCE_MS,
      );
      expect(clicksOf(lines)).toBe('1');
    });

    it('also keeps the first step on its offset', async () => {
      const { lines } = await rig.run(scenario(vanishing(true)), RECORDED);

      expect(markerOf(lines, 0)).toBeLessThanOrEqual(
        SCROLL_OFFSET_MS + MARKER_TOLERANCE_MS,
      );
    });
  });

  describe('removed once the wheel brought it to the position', () => {
    it('counts the step as done in human mode and goes on', async () => {
      const { lines } = await rig.run(
        scenario(vanishing(false)),
        humanEnv('7'),
      );

      expect(lines.find((line) => line.startsWith('failed: '))).toBeUndefined();
      expect(clicksOf(lines)).toBe('1');
    });

    it('counts it as done when a recorded wheel reaches the position', async () => {
      const { lines } = await rig.run(scenario(vanishing(false)), RECORDED);

      expect(lines.find((line) => line.startsWith('failed: '))).toBeUndefined();
      expect(markerOf(lines, 1)).toBeLessThanOrEqual(
        NEXT_OFFSET_MS + MARKER_TOLERANCE_MS,
      );
    });
  });

  describe('removed once a tick that landed after the settle brought it to the position', () => {
    it('counts the step as done in recorded mode and keeps the next step on its offset', async () => {
      const { lines } = await rig.run(
        scenario(`${vanishing(false)}\n${LATE_GOAL_TICK}`),
        RECORDED,
      );

      expect(lines.find((line) => line.startsWith('failed: '))).toBeUndefined();
      expect(markerOf(lines, 1)).toBeLessThanOrEqual(
        NEXT_OFFSET_MS + MARKER_TOLERANCE_MS,
      );
      expect(clicksOf(lines)).toBe('1');
    });
  });

  describe('removed by a capture listener once the wheel brought it to the position', () => {
    // The page's listener is registered before the replay's and sits on the
    // document, or on the list itself: both run after the window's.
    const removeInCapture = (owner: string): string =>
      `await page.locator('#list').evaluate((list, [goal, owner]) => {
        const node = owner === 'document' ? document : list;
        node.addEventListener('scroll', () => {
          if (list.scrollTop === goal) list.remove();
        }, true);
      }, [${String(GOAL_PX)}, ${JSON.stringify(owner)}]);
      ${COUNT_CLICKS}`;

    it.each(['document', 'list'])(
      'counts the step as done in recorded mode when the %s removes it',
      async (owner) => {
        const { lines } = await rig.run(
          scenario(removeInCapture(owner)),
          RECORDED,
        );

        expect(
          lines.find((line) => line.startsWith('failed: ')),
        ).toBeUndefined();
        expect(clicksOf(lines)).toBe('1');
      },
    );

    it('counts it as done in human mode too', async () => {
      const { lines } = await rig.run(
        scenario(removeInCapture('document')),
        humanEnv('7'),
      );

      expect(lines.find((line) => line.startsWith('failed: '))).toBeUndefined();
    });
  });

  describe('removed before the wheel reached the position', () => {
    const early = `await page.locator('#list').evaluate((list) => {
      list.addEventListener('scroll', () => list.remove());
    });`;

    it('keeps the strict failure of the plain scrollTo', async () => {
      const { lines } = await rig.run(scenario(early), humanEnv('7'));

      expect(lines.find((line) => line.startsWith('failed: '))).toMatch(
        /Timeout 2000ms exceeded/u,
      );
    });
  });
});
