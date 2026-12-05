import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig, PageEvent } from '../../support/input-scenario.ts';
import { humanEnv, startInputRig } from '../../support/input-scenario.ts';

const SCROLL_TARGET_PX = 517;
const SECRET = 'p@ss€word-7';
const MULTILINE = 'a"b\n€';
const LONG_VALUE = 'long typed value for a block that lands midway';
// The block arrives once the field holds this many characters, so it lands
// while the value is being typed on any runner. A fixed delay arrived before
// the first key on a slow runner (macOS CI), where the approach, the click and
// the first-key pause of human mode took longer than the delay.
const BLOCK_AT_CHARS = 3;
const WATCH_POLL_MS = 20;
const ABORT_BOUND_MS = 200;
const SETTLE_MS = 600;
// A key call that is in flight when the block arrives cannot be cancelled: the
// browser still delivers that key. The runtime sends none after it, so the
// field may grow by one character once the abort has been reported, never by
// two (typing on would add many in SETTLE_MS).
const IN_FLIGHT_KEYS = 1;
const RECORDED_OFFSET_MS = 6000;
// Goals that make the wheel send ticks inside a recorded window, one after the
// other: a tick that lands after the exact scrollTo shows as a position one
// tick off, so each goal is read back after the late tick had time to land.
const RECORDED_GOALS = [517, 117, 417, 217, 517, 317] as const;
const RECORDED_STEP_GAP_MS = 500;
const LATE_TICK_LANDS_MS = 100;
// A wheel listener that keeps the page busy makes every wheel call return
// late, the way a loaded renderer does.
const BUSY_WHEEL_MS = 10;
// The fixture logs a mouse entering its menu as an "enter" too. The approach to
// the field may cross the menu on its way, so those are not line breaks.
const MENU_ENTER = 'menu';
// A tick that Chromium applies late lands in the first moments after the
// replay's read-back; a position that is still off after this long is a miss.
const SETTLE_POLL_MS = 50;
const SETTLE_MAX_MS = 1500;

interface Positions {
  readonly window: readonly number[];
  readonly list: number;
  readonly wheelless: number;
  readonly shadow: number;
}

const kinds = (events: readonly PageEvent[]): string[] =>
  events.map((event) => event.kind);

describe('human wheel and typing input against logging pages', () => {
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

  async function scrollAndRead(selector: string): Promise<{
    events: readonly PageEvent[];
    positions: Positions;
  }> {
    const { events } = await rig.run(
      wheelPage(`
        await step(rt.scroll(page, [page.locator('${selector}')], [0, ${String(SCROLL_TARGET_PX)}]));
        await page.locator('#report').click();`),
    );
    const report = events.find((event) => event.kind === 'positions');
    return {
      events,
      positions: JSON.parse(report?.detail ?? '{}') as Positions,
    };
  }

  it('scrolls an inner list exactly and leaves the page where it was', async () => {
    const { events, positions } = await scrollAndRead('#list');
    expect(positions.list).toBe(SCROLL_TARGET_PX);
    expect(positions.window).toStrictEqual([0, 0]);
    expect(kinds(events)).toContain('wheel');
  });

  it('scrolls a box that takes no wheel to the exact position without one', async () => {
    const { events, positions } = await scrollAndRead('#wheelless');
    expect(positions.wheelless).toBe(SCROLL_TARGET_PX);
    expect(kinds(events)).not.toContain('wheel');
  });

  it('scrolls a list inside a shadow root exactly', async () => {
    const { positions } = await scrollAndRead('#shadow-list');
    expect(positions.shadow).toBe(SCROLL_TARGET_PX);
    expect(positions.window).toStrictEqual([0, 0]);
  });

  it('ends exactly on every goal of recorded scrolls that wheel in a short window', async () => {
    const steps = RECORDED_GOALS.map(
      (goal, index) => `
        await step(rt.scroll(page, [page.locator('#list')], [0, ${String(goal)}]), ${String((index + 1) * RECORDED_STEP_GAP_MS)});
        await new Promise((resolve) => setTimeout(resolve, ${String(LATE_TICK_LANDS_MS)}));
        console.log('list ' + await settledList(${String(goal)}));`,
    ).join('');

    const settledList = `async function settledList(goal) {
          const read = () => page.locator('#list').evaluate((element) => element.scrollTop);
          const until = performance.now() + ${String(SETTLE_MAX_MS)};
          let top = await read();
          while (top !== goal && performance.now() < until) {
            await new Promise((resolve) => setTimeout(resolve, ${String(SETTLE_POLL_MS)}));
            top = await read();
          }
          return top;
        }`;
    const busy = `
        await page.locator('#list').evaluate((element, ms) => {
          element.addEventListener('wheel', () => {
            const end = performance.now() + ms;
            while (performance.now() < end);
          }, { passive: false });
        }, ${String(BUSY_WHEEL_MS)});`;

    const { events, lines } = await rig.run(
      wheelPage(settledList + busy + steps),
      {
        BROWSER_RECORDER_TIMING: 'recorded',
      },
    );

    const reached = lines
      .filter((line) => line.startsWith('list '))
      .map((line) => Number(line.split(' ')[1]));
    expect(reached).toStrictEqual([...RECORDED_GOALS]);
    expect(kinds(events)).toContain('wheel');
  });

  it('types one key down and up per character into a text field', async () => {
    const { events, lines } = await rig.run(
      logPage(`
        await step(rt.fill(page.locator('#field'), 'Ada'));
        console.log('value ' + await page.locator('#field').inputValue());`),
    );
    const keys = events.filter((event) =>
      ['keydown', 'keyup'].includes(event.kind),
    );
    expect(keys.map((event) => `${event.kind}:${event.detail}`)).toStrictEqual([
      'keydown:A',
      'keyup:A',
      'keydown:d',
      'keyup:d',
      'keydown:a',
      'keyup:a',
    ]);
    expect(lines).toContain('value Ada');
  });

  it('ends a multi-line value with quotes and a euro sign exactly', async () => {
    const { lines } = await rig.run(
      logPage(`
        await step(rt.fill(page.locator('#notes'), ${JSON.stringify(MULTILINE)}));
        console.log('exact ' + (await page.locator('#notes').inputValue() === ${JSON.stringify(MULTILINE)}));`),
    );
    expect(lines).toContain('exact true');
  });

  describe.each([
    ['human', humanEnv('7')],
    ['recorded', { BROWSER_RECORDER_TIMING: 'recorded' }],
  ])('a line break in a value, in %s mode', (_mode, env) => {
    // A person breaks a line in a multi-line field with Shift+Enter; a plain
    // Enter would send the form of a chat box.
    it.each([
      ['a\nb', 1],
      ['a\r\nb', 1],
      ['a\n\nb', 2],
    ])('breaks the line of %j with Shift+Enter only', async (value, breaks) => {
      const { events, lines } = await rig.run(
        logPage(`
          await step(rt.fill(page.locator('#notes'), ${JSON.stringify(value)}), 5000);
          console.log('exact ' + (await page.locator('#notes').inputValue() === ${JSON.stringify(value.replace(/\r\n/gu, '\n'))}));`),
        env,
      );

      expect(
        events
          .filter(
            (event) => event.kind === 'enter' && event.detail !== MENU_ENTER,
          )
          .map((event) => event.detail),
      ).toStrictEqual(Array.from({ length: breaks }, () => 'shift'));
      expect(lines).toContain('exact true');
    });
  });

  it('skips the click into a field that a click just focused', async () => {
    const { events } = await rig.run(
      logPage(`
        await step(rt.click(page.locator('#field')));
        await step(rt.fill(page.locator('#field'), 'ab', { isFocused: true }));`),
    );
    expect(events.filter((event) => event.kind === 'down')).toHaveLength(1);
    expect(events.filter((event) => event.kind === 'keydown')).toHaveLength(2);
  });

  it('clicks into a field that has no focus before typing', async () => {
    const { events } = await rig.run(
      logPage(`await step(rt.fill(page.locator('#field'), 'ab'));`),
    );
    const list = kinds(events);
    expect(list.indexOf('click')).toBeGreaterThanOrEqual(0);
    expect(list.indexOf('click')).toBeLessThan(list.indexOf('keydown'));
  });

  it('prints a typed secret nowhere', async () => {
    const { output, lines } = await rig.run(
      logPage(`
        await step(rt.fill(page.locator('#secret'), ${JSON.stringify(SECRET)}));
        console.log('typed ' + (await page.locator('#secret').inputValue()).length);`),
    );
    expect(output).not.toContain('p@ss');
    // Beside the runtime's own markers, only the line above: a value printed
    // one key per line would add lines without ever forming the whole value.
    expect(lines.filter((line) => !line.startsWith('::'))).toStrictEqual([
      `typed ${String(SECRET.length)}`,
    ]);
  });

  describe.each([
    { mode: 'human', env: humanEnv('7'), offsetMs: 0 },
    {
      mode: 'recorded',
      env: { BROWSER_RECORDER_TIMING: 'recorded' },
      offsetMs: RECORDED_OFFSET_MS,
    },
  ])('a block while typing in $mode mode', ({ env, offsetMs }) => {
    it('aborts at once and sends no key after it, but the one in flight', async () => {
      const { lines } = await rig.run(
        logPage(`
          let failedAt = 0;
          let isOver = false;
          const length = () => page.locator('#field').inputValue().then((text) => text.length);
          const blockWhileTyping = async () => {
            while (!isOver && (await length()) < ${String(BLOCK_AT_CHARS)}) {
              await new Promise((resolve) => setTimeout(resolve, ${String(WATCH_POLL_MS)}));
            }
            if (isOver) return;
            failedAt = performance.now();
            rt.fail(new Error('blocked by probe'));
          };
          blockWhileTyping().catch(() => {});
          let atFailure = -1;
          try {
            await step(rt.fill(page.locator('#field'), ${JSON.stringify(LONG_VALUE)}), ${String(offsetMs)});
          } catch {
            console.log('aborted ' + Math.round(performance.now() - failedAt));
            atFailure = await length();
          }
          isOver = true;
          await new Promise((resolve) => setTimeout(resolve, ${String(SETTLE_MS)}));
          console.log('typed ' + atFailure + ' then ' + await length());`),
        env,
      );

      const aborted = Number(
        lines.find((line) => line.startsWith('aborted '))?.split(' ')[1],
      );
      const typed = /^typed (-?\d+) then (\d+)$/u.exec(
        lines.find((line) => line.startsWith('typed ')) ?? '',
      );
      expect(aborted).toBeLessThanOrEqual(ABORT_BOUND_MS);
      expect(Number(typed?.[1])).toBeGreaterThanOrEqual(BLOCK_AT_CHARS);
      expect(Number(typed?.[1])).toBeLessThan(LONG_VALUE.length);
      expect(Number(typed?.[2]) - Number(typed?.[1])).toBeLessThanOrEqual(
        IN_FLIGHT_KEYS,
      );
      expect(Number(typed?.[2])).toBeLessThan(LONG_VALUE.length);
    });
  });

  it('keeps the markers the replay reads, one per step and a final done', async () => {
    const { lines } = await rig.run(
      logPage(`
        await step(rt.click(page.locator('#target')));
        await step(rt.fill(page.locator('#field'), 'x'));
        rt.done();`),
    );
    const markers = lines
      .filter((line) => /^::(step|done)\b/u.test(line))
      .map((line) => line.split(' ').slice(0, 2).join(' '));
    expect(markers[0]).toBe('::step 0');
    expect(markers[1]).toBe('::step 1');
    expect(markers[2]).toMatch(/^::done \d+$/u);
    expect(markers).toHaveLength(3);
  });
});
