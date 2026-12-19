import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig } from '../../support/input-scenario.ts';
import { humanEnv, startInputRig } from '../../support/input-scenario.ts';

// Scrollers whose offset runs from minus their extent to zero, met at their
// start. The wheel has to aim below zero there; aimed at zero it sends nothing
// and the exact scrollTo alone moves the element.
const BOX = 'position:absolute;left:300px;top:200px;width:240px;height:160px';
const CASES = [
  {
    name: 'a page whose body flows right to left',
    markup:
      '<body dir="rtl" style="margin:0"><div style="width:4000px;height:600px"></div>',
    chain: '[]',
    goal: [-500, 0],
    read: '[window.scrollX, window.scrollY]',
  },
  {
    name: 'a column-reverse box',
    markup: `<body><div id="box" style="${BOX};display:flex;flex-direction:column-reverse;overflow-y:auto"><div style="flex:none;height:1200px"></div></div>`,
    chain: "[page.locator('#box')]",
    goal: [0, -400],
    read: "[document.getElementById('box').scrollLeft, document.getElementById('box').scrollTop]",
  },
  {
    name: 'a row-reverse box',
    markup: `<body><div id="box" style="${BOX};display:flex;flex-direction:row-reverse;overflow-x:auto;overflow-y:hidden"><div style="flex:none;width:1200px;height:100px"></div></div>`,
    chain: "[page.locator('#box')]",
    goal: [-300, 0],
    read: "[document.getElementById('box').scrollLeft, document.getElementById('box').scrollTop]",
  },
] as const;

const COUNT_WHEELS = `await page.evaluate(() => {
  window.wheelCount = 0;
  document.addEventListener('wheel', () => { window.wheelCount += 1; }, { capture: true, passive: true });
});`;

describe('human wheel input against scrollers that start below zero', () => {
  let rig: InputRig;

  beforeAll(async () => {
    rig = await startInputRig();
  });
  afterAll(async () => {
    await rig.close();
  });

  it.each(CASES)(
    'wheels $name toward its goal and ends exactly on it',
    async ({ markup, chain, goal, read }) => {
      const { lines } = await rig.run(
        `await page.setContent(${JSON.stringify(`<!doctype html>${markup}</body>`)});
        ${COUNT_WHEELS}
        await step(rt.scroll(page, ${chain}, ${JSON.stringify(goal)}));
        console.log('wheels ' + await page.evaluate(() => window.wheelCount));
        console.log('ended ' + JSON.stringify(await page.evaluate(() => ${read})));`,
        humanEnv('7'),
      );

      const wheels = Number(
        lines.find((line) => line.startsWith('wheels '))?.split(' ')[1],
      );
      expect(wheels).toBeGreaterThan(0);
      expect(lines).toContain(`ended ${JSON.stringify(goal)}`);
    },
  );
});
