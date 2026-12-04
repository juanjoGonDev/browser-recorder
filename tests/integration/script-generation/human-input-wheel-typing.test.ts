import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig, PageEvent } from '../../support/input-scenario.ts';
import { startInputRig } from '../../support/input-scenario.ts';

const SCROLL_TARGET_PX = 517;
const SECRET = 'p@ss€word-7';
const MULTILINE = 'a"b\n€';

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
    expect(lines).toContain(`typed ${String(SECRET.length)}`);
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
