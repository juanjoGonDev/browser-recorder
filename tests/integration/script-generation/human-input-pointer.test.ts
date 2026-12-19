import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type {
  InputRig,
  PageEvent,
  Point,
} from '../../support/input-scenario.ts';
import {
  humanEnv,
  pointOf,
  startInputRig,
} from '../../support/input-scenario.ts';

const MIN_APPROACH_MOVES = 5;
const SEED = '7';
const RECORDED = { BROWSER_RECORDER_TIMING: 'recorded' };
const TARGET_BOX = { left: 520, top: 360, right: 680, bottom: 420 };
const DROP_BOX = { left: 700, top: 560, right: 800, bottom: 620 };
const BORDER_SLACK_PX = 3;
const PAINTED_FRAMES = 2;
const PAINTED = `await page.evaluate((frames) => new Promise((resolve) => {
  const wait = (left) => requestAnimationFrame(() => (left > 1 ? wait(left - 1) : resolve()));
  wait(frames);
}), ${String(PAINTED_FRAMES)});`;
// A straight path measures about 2 px here (integer rounding and the click's
// own move); the seeded curve bends tens of pixels.
const MIN_CURVE_PX = 10;

const kinds = (events: readonly PageEvent[]): string[] =>
  events.map((event) => event.kind);

function isInside(point: Point, box: typeof TARGET_BOX): boolean {
  return (
    point.x >= box.left - BORDER_SLACK_PX &&
    point.x <= box.right + BORDER_SLACK_PX &&
    point.y >= box.top - BORDER_SLACK_PX &&
    point.y <= box.bottom + BORDER_SLACK_PX
  );
}

function bendOf(points: readonly Point[]): number {
  const first = points.at(0);
  const last = points.at(-1);
  if (first === undefined || last === undefined) return 0;
  const run = Math.hypot(last.x - first.x, last.y - first.y) || 1;
  const offsets = points.map((point) =>
    Math.abs(
      ((last.x - first.x) * (first.y - point.y) -
        (first.x - point.x) * (last.y - first.y)) /
        run,
    ),
  );
  return Math.max(...offsets);
}

describe('human pointer input against a logging page', () => {
  let rig: InputRig;

  beforeAll(async () => {
    rig = await startInputRig();
  });
  afterAll(async () => {
    await rig.close();
  });

  function scenario(body: string): string {
    const base = JSON.stringify(rig.server.urlFor('input-log.html'));
    return `await page.goto(${base});\n${PAINTED}\n${body}`;
  }

  it('moves along a curve to the target before the click lands', async () => {
    const { events } = await rig.run(
      scenario(`await step(rt.click(page.locator('#target')));`),
    );
    const moves = events.filter((event) => event.kind === 'move');
    const down = events.find((event) => event.kind === 'down');
    expect(moves.length).toBeGreaterThanOrEqual(MIN_APPROACH_MOVES);
    expect(kinds(events).slice(-3)).toStrictEqual(['down', 'up', 'click']);
    expect(isInside(pointOf(down as PageEvent), TARGET_BOX)).toBe(true);
    expect(bendOf(moves.map(pointOf))).toBeGreaterThan(MIN_CURVE_PX);
  });

  it('hovers the menu through real mouse moves and a dblclick lands too', async () => {
    const { events } = await rig.run(
      scenario(`
        await step(rt.hover(page.locator('#menu')));
        await step(rt.dblclick(page.locator('#target')));`),
    );
    const list = kinds(events);
    expect(list.indexOf('enter')).toBeGreaterThan(MIN_APPROACH_MOVES);
    expect(list).toContain('dblclick');
    expect(list.filter((kind) => kind === 'click')).toHaveLength(2);
  });

  it('checks a box and picks an option without a button event', async () => {
    const { lines, events } = await rig.run(
      scenario(`
        await step(rt.check(page.locator('#agree'), true));
        console.log('checked ' + await page.locator('#agree').isChecked());
        await page.evaluate(() => fetch('/__report?state=mark%7C0%7Cselect'));
        await step(rt.select(page.locator('#choice'), ['b']));
        console.log('chose ' + await page.locator('#choice').inputValue());`),
    );
    expect(lines).toContain('checked true');
    expect(lines).toContain('chose b');
    const afterMark = events.slice(
      events.findIndex((event) => event.kind === 'mark'),
    );
    const buttons = afterMark.filter((event) =>
      ['down', 'up', 'click'].includes(event.kind),
    );
    expect(buttons).toHaveLength(0);
    expect(
      afterMark.filter((event) => event.kind === 'move').length,
    ).toBeGreaterThan(0);
  });

  it('starts the second approach where the first one ended', async () => {
    const { events } = await rig.run(
      scenario(`
        await step(rt.click(page.locator('#target')));
        await page.evaluate(() => fetch('/__report?state=mark%7C0%7Csecond'));
        await step(rt.hover(page.locator('#menu')));`),
    );
    const split = events.findIndex((event) => event.kind === 'mark');
    const end = pointOf(events[split - 1]);
    const second = events.slice(split).filter((event) => event.kind === 'move');
    const first = pointOf(second[0]);
    const last = pointOf(second.at(-1) as PageEvent);
    const total = Math.hypot(last.x - end.x, last.y - end.y);
    expect(Math.hypot(first.x - end.x, first.y - end.y)).toBeLessThan(
      total / 2,
    );
  });

  it('holds the button while the drag carries and releases it on the drop', async () => {
    const { events } = await rig.run(
      scenario(
        `await step(rt.drag(page.locator('#source'), page.locator('#drop')));`,
      ),
    );
    const list = kinds(events);
    const down = list.indexOf('down');
    const up = list.lastIndexOf('up');
    const carried = events
      .slice(down, up)
      .filter((event) => event.kind === 'move');
    expect(carried.length).toBeGreaterThanOrEqual(MIN_APPROACH_MOVES);
    expect(isInside(pointOf(events[up]), DROP_BOX)).toBe(true);
  });

  it('drops an element on an HTML5 drop zone', async () => {
    const { lines } = await rig.run(
      `await page.goto(${JSON.stringify(rig.server.urlFor('drag.html'))});
       await step(rt.drag(page.locator('#item'), page.locator('#zone')));
       console.log('dropped ' + await page.locator('#dropped').textContent());`,
    );
    expect(lines).toContain('dropped yes');
  });

  it('clicks inside an iframe where the approach ended', async () => {
    const { events } = await rig.run(
      `await page.goto(${JSON.stringify(rig.server.urlFor('input-log-iframe.html'))});
       await step(rt.click(page.frameLocator('#inner').locator('#target')));`,
    );
    const moves = events.filter((event) => event.kind === 'move');
    const down = events.find((event) => event.kind === 'down');
    expect(moves.length).toBeGreaterThanOrEqual(MIN_APPROACH_MOVES);
    expect(isInside(pointOf(down as PageEvent), TARGET_BOX)).toBe(true);
    expect(pointOf(moves.at(-1) as PageEvent)).toStrictEqual(
      pointOf(down as PageEvent),
    );
  });

  it('gives the same pointer path twice for a seed and another for a new seed', async () => {
    const body = scenario(`await step(rt.click(page.locator('#target')));`);
    const path = async (seed: string): Promise<string[]> =>
      (await rig.run(body, humanEnv(seed))).events
        .filter((event) => event.kind === 'move')
        .map((event) => event.detail);
    const first = await path('7');
    expect(await path('7')).toStrictEqual(first);
    expect(await path('8')).not.toStrictEqual(first);
  });

  it('runs an instant action when the gap is too short for any motion', async () => {
    const { events, lines } = await rig.run(
      scenario(`await step(rt.click(page.locator('#target')), 40);`),
      { BROWSER_RECORDER_TIMING: 'recorded' },
    );
    expect(
      events.filter((event) => event.kind === 'move').length,
    ).toBeLessThanOrEqual(2);
    expect(kinds(events)).toContain('click');
    expect(lines.some((line) => line.startsWith('::step 0 '))).toBe(true);
  });

  async function recordedRun(
    offsets: readonly [number, number],
    env: Readonly<Record<string, string>> = RECORDED,
  ) {
    const { lines, events } = await rig.run(
      scenario(`
        await step(rt.click(page.locator('#target')), ${String(offsets[0])});
        await step(rt.hover(page.locator('#menu')), ${String(offsets[1])});
        rt.done();`),
      env,
    );
    const marks = lines
      .filter((line) => line.startsWith('::step '))
      .map((line) => Number(line.split(' ')[2]));
    return {
      lines,
      marks,
      moves: events.filter((event) => event.kind === 'move').length,
    };
  }

  function expectOnOffsets(
    marks: readonly number[],
    offsets: readonly number[],
  ): void {
    expect(marks).toHaveLength(offsets.length);
    marks.forEach((elapsed, index) => {
      expect(elapsed - (offsets[index] ?? 0)).toBeGreaterThanOrEqual(0);
      expect(elapsed - (offsets[index] ?? 0)).toBeLessThanOrEqual(100);
    });
  }

  it('lands each recorded step on its offset within the tolerance', async () => {
    const offsets = [1800, 2900] as const;

    const { lines, marks } = await recordedRun(offsets);

    expectOnOffsets(marks, offsets);
    expect(lines.at(-1)).toMatch(/^::done \d+$/u);
  });

  it('compresses an approach into a gap shorter than its natural time and still lands on the offset', async () => {
    // The same seed draws the same two paths in human mode, which sends every
    // planned move however slow the machine is, so the baseline is the plan
    // itself and not a second timed run that load could compress as well.
    const planned = await recordedRun([0, 0], humanEnv(SEED));
    const offsets = [1800, 2100] as const;

    const { marks, moves } = await recordedRun(offsets, {
      ...RECORDED,
      BROWSER_RECORDER_SEED: SEED,
    });

    expectOnOffsets(marks, offsets);
    expect(moves).toBeGreaterThan(MIN_APPROACH_MOVES * 2);
    expect(moves).toBeLessThan(planned.moves);
  });

  it('never enables Runtime or Console on the sessions it opens', async () => {
    const { lines } = await rig.run(
      scenario(`
        await step(rt.click(page.locator('#target')));
        console.log('methods ' + sessionMethods.join(','));`),
    );
    const methods = lines.find((line) => line.startsWith('methods ')) ?? '';
    expect(methods).toContain('Page.getLayoutMetrics');
    expect(methods).not.toMatch(/(Runtime|Console)\.enable/u);
  });
});
