import { chromium } from 'patchright';
import type { Browser, Page } from 'patchright';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { loadWheelProbePrelude } from '../../support/load-input-preludes.ts';
import type { WheelProbeState } from '../../support/load-input-preludes.ts';

const probe = loadWheelProbePrelude();
const TYPE = 'br-probe-origin-test';
const FAR_BELOW = -1_000_000;

// Boxes whose scroll offset runs below zero on one axis, and one whose two
// flips cancel out. Each box is 240 by 160 with content far larger.
const BOX = 'position:absolute;width:240px;height:160px';
const BOXES = `
  <div id="vertical-rl" style="${BOX};left:20px;top:20px;writing-mode:vertical-rl;overflow:scroll">
    <div style="width:1200px;height:100px"></div></div>
  <div id="vertical-lr-rtl" style="${BOX};left:300px;top:20px;writing-mode:vertical-lr;direction:rtl;overflow:scroll">
    <div style="width:100px;height:1200px"></div></div>
  <div id="column-reverse" style="${BOX};left:580px;top:20px;display:flex;flex-direction:column-reverse;overflow-y:auto">
    <div style="flex:none;height:1200px"></div></div>
  <div id="row-reverse" style="${BOX};left:20px;top:240px;display:flex;flex-direction:row-reverse;overflow-x:auto;overflow-y:hidden">
    <div style="flex:none;width:1200px;height:100px"></div></div>
  <div id="row-reverse-rtl" style="${BOX};left:300px;top:240px;display:flex;flex-direction:row-reverse;direction:rtl;overflow-x:auto;overflow-y:hidden">
    <div style="flex:none;width:1200px;height:100px"></div></div>
  <div id="column-reverse-vertical-rl" style="${BOX};left:580px;top:240px;writing-mode:vertical-rl;display:flex;flex-direction:column-reverse;overflow-x:auto;overflow-y:hidden">
    <div style="flex:none;width:1200px;height:100px"></div></div>
  <div id="plain" style="${BOX};left:20px;top:460px;overflow:auto">
    <div style="width:1200px;height:1200px"></div></div>`;
const WIDE_PAGE = '<div style="width:4000px;height:3000px"></div>';

describe('src/script-generation/domain/wheel-probe-prelude.ts', () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await chromium.launch({ headless: true });
  });

  afterAll(async () => {
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext()).newPage();
  });

  /** Runs a probe function in the page, as the wheel-probe tests do. */
  function runIn<T>(
    fn: (...args: never[]) => T,
    ...args: unknown[]
  ): Promise<T> {
    const call = args.map((arg) => JSON.stringify(arg)).join(',');
    return page.evaluate<T>(`(${fn.toString()})(${call})`);
  }

  async function probeOf(selector: string | null): Promise<WheelProbeState> {
    await runIn(probe.armWheelProbe, TYPE, { isPage: selector === null });
    if (selector !== null) {
      await page
        .locator(selector)
        .dispatchEvent(TYPE, { bubbles: true, composed: true });
    }
    return runIn(probe.readWheelProbe, TYPE);
  }

  /** Where the browser really stops when asked to scroll far below zero. */
  function lowestOffset(selector: string | null): Promise<number[]> {
    return page.evaluate(
      ([target, far]) => {
        if (target === null) {
          window.scrollTo(far, far);
          return [window.scrollX, window.scrollY];
        }
        const element = document.querySelector(target);
        element?.scrollTo(far, far);
        return [
          element?.scrollLeft ?? Number.NaN,
          element?.scrollTop ?? Number.NaN,
        ];
      },
      [selector, FAR_BELOW] as const,
    );
  }

  describe('where each axis of an element starts', () => {
    beforeEach(async () => {
      await page.setContent(`<!doctype html><body>${BOXES}</body>`);
    });

    it.each([
      ['vertical-rl', [-1, 0]],
      ['vertical-lr-rtl', [0, -1]],
      ['column-reverse', [0, -1]],
      ['row-reverse', [-1, 0]],
      ['row-reverse-rtl', [0, 0]],
      ['column-reverse-vertical-rl', [0, 0]],
      ['plain', [0, 0]],
    ])(
      'reports the lowest offset the browser allows for the %s box, at its start',
      async (id, signs) => {
        const state = await probeOf(`#${id}`);

        const lowest = await lowestOffset(`#${id}`);
        expect(state.min).toStrictEqual(lowest);
        expect(lowest.map(Math.sign)).toStrictEqual(signs);
      },
    );

    it('reports the same start for a column-reverse box already scrolled below zero', async () => {
      await page.locator('#column-reverse').evaluate((element) => {
        element.scrollTop = -200;
      });

      const state = await probeOf('#column-reverse');

      expect(state.min).toStrictEqual(await lowestOffset('#column-reverse'));
    });
  });

  describe('where each axis of the page starts', () => {
    it.each([
      ['a right-to-left body', `<body dir="rtl" style="margin:0">`, [-1, 0]],
      [
        'a right-to-left root',
        `<html dir="rtl"><body style="margin:0">`,
        [-1, 0],
      ],
      [
        'a vertical-rl body',
        `<body style="margin:0;writing-mode:vertical-rl">`,
        [-1, 0],
      ],
      ['a left-to-right page', `<body style="margin:0">`, [0, 0]],
    ])(
      'reports the lowest offset the browser allows for %s',
      async (_name, opening, signs) => {
        await page.setContent(`<!doctype html>${opening}${WIDE_PAGE}</body>`);

        const state = await probeOf(null);

        const lowest = await lowestOffset(null);
        expect(state.min).toStrictEqual(lowest);
        expect(lowest.map(Math.sign)).toStrictEqual(signs);
      },
    );
  });
});
