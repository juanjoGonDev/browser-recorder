import { chromium } from 'patchright';
import type { Browser, Page } from 'patchright';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { FixtureServer } from '../../support/fixture-server.ts';
import { startFixtureServer } from '../../support/fixture-server.ts';
import { loadWheelProbePrelude } from '../../support/load-input-preludes.ts';
import type {
  WheelProbeSettings,
  WheelProbeState,
} from '../../support/load-input-preludes.ts';

const probe = loadWheelProbePrelude();
const TYPE = 'br-probe-test';
const VERTICAL: WheelProbeSettings = { isPage: false };
const LIST_OFFSET = 250;
// How far the right-to-left box of the fixture scrolls.
const RTL_EXTENT = 1300;

// Page-side snippets, as strings: they run in the page's own world, where the
// probe runs in these tests.
const SCROLL_LISTENER_SPY = `(() => {
  const live = new Set();
  const proto = EventTarget.prototype;
  const add = proto.addEventListener;
  const remove = proto.removeEventListener;
  proto.addEventListener = function (type, listener, ...rest) {
    if (type === 'scroll') live.add(listener);
    return add.call(this, type, listener, ...rest);
  };
  proto.removeEventListener = function (type, listener, ...rest) {
    if (type === 'scroll') live.delete(listener);
    return remove.call(this, type, listener, ...rest);
  };
  window.liveScrollListeners = () => live.size;
})()`;
const LIVE_SCROLL_LISTENERS = 'window.liveScrollListeners()';
const SHADOW_ROOT = `document.getElementById('host').shadowRoot`;
const SHADOW_LIST = `${SHADOW_ROOT}.getElementById('shadow-list')`;
const SHADOW_LIST_IS_GONE = `${SHADOW_LIST} === null`;
const REMOVE_SHADOW_LIST_IN_CAPTURE = `${SHADOW_LIST}.addEventListener('scroll', (event) => event.target.remove(), true)`;
const REMOVE_IN_CAPTURE = `(owner) => {
  const node = owner === 'document' ? document : document.getElementById(owner);
  node.addEventListener('scroll', (event) => {
    if (event.target.id === 'list') event.target.remove();
  }, true);
}`;

describe('the wheel probe functions in a real isolated world', () => {
  let server: FixtureServer;
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    server = await startFixtureServer();
    browser = await chromium.launch({ headless: true });
  });

  afterAll(async () => {
    await browser.close();
    await server.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext()).newPage();
    await page.goto(server.urlFor('input-log-wheel.html'));
  });

  /** Runs a probe function in the page's isolated world, like the runtime does. */
  function runIn<T>(
    fn: (...args: never[]) => T,
    ...args: unknown[]
  ): Promise<T> {
    const call = args.map((arg) => JSON.stringify(arg)).join(',');
    return page.evaluate<T>(`(${fn.toString()})(${call})`);
  }

  /** Arms the probe, has Patchright dispatch the event at the element, reads. */
  async function probeElement(
    selector: string,
    settings: WheelProbeSettings = VERTICAL,
  ): Promise<WheelProbeState> {
    await runIn(probe.armWheelProbe, TYPE, settings);
    await page
      .locator(selector)
      .dispatchEvent(TYPE, { bubbles: true, composed: true });
    return runIn(probe.readWheelProbe, TYPE);
  }

  /** The element at a point given as fractions of a box, shadow roots pierced. */
  async function hitAt(
    selector: string,
    fraction: readonly [number, number],
  ): Promise<string> {
    const box = await page.locator(selector).boundingBox();
    const x = (box?.x ?? 0) + fraction[0] * (box?.width ?? 0);
    const y = (box?.y ?? 0) + fraction[1] * (box?.height ?? 0);
    return page.evaluate(
      ([pointX, pointY]) => {
        let hit = document.elementFromPoint(pointX, pointY);
        while (hit?.shadowRoot) {
          const inner = hit.shadowRoot.elementFromPoint(pointX, pointY);
          if (inner === null || inner === hit) break;
          hit = inner;
        }
        return (
          hit?.closest('#list, #shadow-list, #covered')?.id ?? hit?.id ?? ''
        );
      },
      [x, y] as [number, number],
    );
  }

  it('finds clear points on a plain scrollable list, inside it', async () => {
    const state = await probeElement('#list');

    expect(state.isFound).toBe(true);
    expect(state.error).toBe('');
    expect(state.fractions.length).toBeGreaterThan(0);
    for (const fraction of state.fractions) {
      expect(fraction[0]).toBeGreaterThan(0);
      expect(fraction[0]).toBeLessThan(1);
      expect(await hitAt('#list', fraction)).toBe('list');
    }
  });

  it('reports how far the element scrolls on each axis', async () => {
    const reach = await page
      .locator('#list')
      .evaluate((element) => [
        element.scrollWidth - element.clientWidth,
        element.scrollHeight - element.clientHeight,
      ]);

    const state = await probeElement('#list');

    expect(state.max).toStrictEqual(reach);
    expect(state.max?.[1]).toBeGreaterThan(0);
  });

  it('reports how far the page scrolls for a page probe', async () => {
    await runIn(probe.armWheelProbe, TYPE, { ...VERTICAL, isPage: true });

    const state = await runIn(probe.readWheelProbe, TYPE);

    const reach = await page.evaluate(() => [
      Math.max(
        0,
        document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
      Math.max(
        0,
        document.documentElement.scrollHeight -
          document.documentElement.clientHeight,
      ),
    ]);
    expect(state.max).toStrictEqual(reach);
  });

  it('reports a range that starts at zero for a left-to-right element and at minus its extent for a right-to-left one', async () => {
    const left = await probeElement('#list');
    const right = await probeElement('#rtl');

    expect(left.min).toStrictEqual([0, 0]);
    expect(right.min).toStrictEqual([-1300, 0]);
    expect(right.max).toStrictEqual([1300, 0]);
  });

  it('finds clear points inside an open shadow root', async () => {
    const state = await probeElement('#shadow-list');

    expect(state.isFound).toBe(true);
    expect(state.fractions.length).toBeGreaterThan(0);
    expect(await hitAt('#host', state.fractions[0] ?? [0, 0])).toBe(
      'shadow-list',
    );
  });

  it('finds no point on a box the wheel does not scroll', async () => {
    const state = await probeElement('#wheelless');

    expect(state.isFound).toBe(true);
    expect(state.fractions).toStrictEqual([]);
  });

  it('finds no point on a list that is fully covered', async () => {
    const state = await probeElement('#covered');

    expect(state.isFound).toBe(true);
    expect(state.fractions).toStrictEqual([]);
  });

  it('reports an unreachable element as an error and not as a point', async () => {
    await runIn(probe.armWheelProbe, TYPE, VERTICAL);
    await page.evaluate((type) => {
      document.dispatchEvent(new Event(type, { composed: true }));
    }, TYPE);
    await page.evaluate((type) => window.dispatchEvent(new Event(type)), TYPE);

    const state = await runIn(probe.readWheelProbe, TYPE);

    expect(state.isFound).toBe(false);
    expect(state.error).toBe('The element to scroll is not reachable');
  });

  describe('for the page itself', () => {
    const pageProbe: WheelProbeSettings = { ...VERTICAL, isPage: true };

    it('finds the points where no inner list takes the wheel', async () => {
      await runIn(probe.armWheelProbe, TYPE, pageProbe);
      const state = await runIn(probe.readWheelProbe, TYPE);

      expect(state.isFound).toBe(true);
      expect(state.fractions.length).toBeGreaterThan(0);
      const viewport = page.viewportSize();
      for (const fraction of state.fractions) {
        const x = fraction[0] * (viewport?.width ?? 0);
        const hit = await page.evaluate(
          ([pointX, pointY]) =>
            document.elementFromPoint(pointX, pointY)?.closest('.box')?.id ??
            '',
          [x, fraction[1] * (viewport?.height ?? 0)],
        );
        expect(hit).toBe('');
      }
    });

    it('finds nothing when an inner list covers every candidate', async () => {
      await page.evaluate(() => {
        const cover = document.createElement('div');
        cover.className = 'box scrolls';
        cover.style.cssText =
          'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:5';
        cover.innerHTML = '<div class="content"></div>';
        document.body.append(cover);
      });
      await runIn(probe.armWheelProbe, TYPE, pageProbe);

      const state = await runIn(probe.readWheelProbe, TYPE);

      expect(state.isFound).toBe(true);
      expect(state.fractions).toStrictEqual([]);
    });
  });

  describe('for the page with a frame on it', () => {
    const pageProbe: WheelProbeSettings = { ...VERTICAL, isPage: true };
    const half = 0.5;

    async function frameOver(width: string): Promise<void> {
      await page.evaluate((frameWidth) => {
        const frame = document.createElement('iframe');
        frame.style.cssText = `position:fixed;left:0;top:0;width:${frameWidth};height:100vh;border:0;z-index:5`;
        document.body.append(frame);
      }, width);
    }

    it('finds nothing when a frame covers every candidate, because the frame takes the wheel', async () => {
      await frameOver('100vw');
      await runIn(probe.armWheelProbe, TYPE, pageProbe);

      const state = await runIn(probe.readWheelProbe, TYPE);

      expect(state.isFound).toBe(true);
      expect(state.fractions).toStrictEqual([]);
    });

    it('keeps only the candidates the frame does not cover', async () => {
      await frameOver('50vw');
      await runIn(probe.armWheelProbe, TYPE, pageProbe);

      const state = await runIn(probe.readWheelProbe, TYPE);

      expect(state.fractions.length).toBeGreaterThan(0);
      for (const fraction of state.fractions) {
        expect(fraction[0]).toBeGreaterThanOrEqual(half);
      }
    });
  });

  describe('reading the position and releasing', () => {
    it('reads the element position the probe kept, then forgets it', async () => {
      await probeElement('#list');
      await page.locator('#list').evaluate((element, top) => {
        element.scrollTop = top;
      }, LIST_OFFSET);

      const position = await runIn(probe.readWheelPosition, TYPE);
      await runIn(probe.releaseWheelProbe, TYPE);
      const after = await runIn(probe.readWheelPosition, TYPE);

      expect(position).toStrictEqual([0, LIST_OFFSET]);
      expect(after).toBeNull();
    });

    describe('the scroll listener it keeps on the element', () => {
      it.each(['#list', '#shadow-list', '#wheelless', '#covered'])(
        'is there once the probe accepted %s and gone once it is released',
        async (selector) => {
          await page.evaluate(SCROLL_LISTENER_SPY);
          await probeElement(selector);
          const whileArmed = await page.evaluate(LIVE_SCROLL_LISTENERS);

          await runIn(probe.releaseWheelProbe, TYPE);
          const afterRelease = await page.evaluate(LIVE_SCROLL_LISTENERS);

          expect(whileArmed).toBe(1);
          expect(afterRelease).toBe(0);
        },
      );
    });

    describe('for an element the page removes in response to the scroll', () => {
      // The page's own listener is registered first, as it would be on a real
      // page, and removes the list as soon as it scrolled.
      async function removeOnScroll(): Promise<void> {
        await page.locator('#list').evaluate((element) => {
          element.addEventListener('scroll', () => {
            element.remove();
          });
        });
      }

      async function scrollListTo(top: number): Promise<void> {
        await page.locator('#list').evaluate((element, offset) => {
          element.scrollTop = offset;
        }, top);
        await page.waitForFunction(
          () => document.querySelector('#list') === null,
        );
      }

      it('answers where it was last seen, since a detached element reads zero', async () => {
        await removeOnScroll();
        await probeElement('#list');

        await scrollListTo(LIST_OFFSET);
        const position = await runIn(probe.readWheelPosition, TYPE);

        expect(position).toStrictEqual([0, LIST_OFFSET]);
      });

      it('answers the last of several positions', async () => {
        await removeOnScroll();
        await probeElement('#list');
        await scrollListTo(LIST_OFFSET + LIST_OFFSET);

        const position = await runIn(probe.readWheelPosition, TYPE);

        expect(position).toStrictEqual([0, LIST_OFFSET + LIST_OFFSET]);
      });

      describe('from a listener in the capture phase', () => {
        // The page's listener is registered first, as it would be on a real
        // page. The probe's runs first anyway, since it sits on the first node
        // of the event's path, the window, and the page's is further down.
        it.each(['document', 'list'])(
          'answers where it was last seen when a capture listener on the %s removes it',
          async (owner) => {
            await page.evaluate(
              `(${REMOVE_IN_CAPTURE})(${JSON.stringify(owner)})`,
            );
            await probeElement('#list');

            await scrollListTo(LIST_OFFSET);
            const position = await runIn(probe.readWheelPosition, TYPE);

            expect(position).toStrictEqual([0, LIST_OFFSET]);
          },
        );

        it('answers where it was last seen for an element in a shadow root, whose scrolls end at its root', async () => {
          await page.evaluate(REMOVE_SHADOW_LIST_IN_CAPTURE);
          await probeElement('#shadow-list');

          await page.evaluate(
            `${SHADOW_LIST}.scrollTop = ${String(LIST_OFFSET)}`,
          );
          await page.waitForFunction(SHADOW_LIST_IS_GONE);
          const position = await runIn(probe.readWheelPosition, TYPE);

          expect(position).toStrictEqual([0, LIST_OFFSET]);
        });
      });

      it('answers nothing for an element that went away without any scroll', async () => {
        await probeElement('#list');
        await page.locator('#list').evaluate((element) => {
          element.remove();
        });

        const position = await runIn(probe.readWheelPosition, TYPE);

        expect(position).toBeNull();
      });
    });

    describe('whether a tick still on its way can move the element on', () => {
      it('answers yes for a list in the page that is short of the point', async () => {
        await probeElement('#list');

        const canMove = await runIn(probe.canWheelTargetMoveOn, TYPE, [
          0,
          LIST_OFFSET,
        ]);

        expect(canMove).toBe(true);
      });

      it('answers no once the page removed the list', async () => {
        await probeElement('#list');
        await page.locator('#list').evaluate((element) => {
          element.remove();
        });

        const canMove = await runIn(probe.canWheelTargetMoveOn, TYPE, [
          0,
          LIST_OFFSET,
        ]);

        expect(canMove).toBe(false);
      });

      it('answers no for a list at the end of its extent as it is now', async () => {
        const { max } = await probeElement('#list');
        const end = max?.[1] ?? 0;
        await page.locator('#list').evaluate((element, top) => {
          element.scrollTop = top;
        }, end);

        const canMove = await runIn(probe.canWheelTargetMoveOn, TYPE, [
          0,
          end + LIST_OFFSET,
        ]);

        expect(canMove).toBe(false);
      });

      it.each([
        [0, -LIST_OFFSET, true],
        [-RTL_EXTENT, -RTL_EXTENT - LIST_OFFSET, false],
      ])(
        'answers for a right-to-left box at %i on its way to %i: %s',
        async (left, toward, isExpected) => {
          await probeElement('#rtl');
          await page.locator('#rtl').evaluate((element, offset) => {
            element.scrollLeft = offset;
          }, left);

          const canMove = await runIn(probe.canWheelTargetMoveOn, TYPE, [
            toward,
            0,
          ]);

          expect(canMove).toBe(isExpected);
        },
      );
    });

    it('reads the page position for a page probe', async () => {
      await runIn(probe.armWheelProbe, TYPE, { ...VERTICAL, isPage: true });
      await page.evaluate(() => {
        window.scrollTo(0, 321);
      });

      const position = await runIn(probe.readWheelPosition, TYPE);

      expect(position).toStrictEqual([0, 321]);
    });
  });
});
