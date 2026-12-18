import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig, PageEvent } from '../../support/input-scenario.ts';
import { humanEnv, startInputRig } from '../../support/input-scenario.ts';

// A right-to-left scroller runs its scrollLeft from minus its extent to zero:
// a recorded goal of -500 lies inside that range, and the wheel has to go
// towards it, which is negative deltaX.
const GOAL: readonly [number, number] = [-500, 0];

const wheelDeltasX = (events: readonly PageEvent[]): number[] =>
  events
    .filter((event) => event.kind === 'wheel')
    .map((event) => Number(event.detail.split(',')[0]));

describe('human wheel input against a right-to-left scroller', () => {
  let rig: InputRig;

  beforeAll(async () => {
    rig = await startInputRig();
  });
  afterAll(async () => {
    await rig.close();
  });

  it('wheels towards a negative goal and ends exactly on it', async () => {
    const { events } = await rig.run(
      `await page.goto(${JSON.stringify(rig.server.urlFor('input-log-wheel.html'))});
      await step(rt.scroll(page, [page.locator('#rtl')], [${String(GOAL[0])}, ${String(GOAL[1])}]));
      await page.locator('#report').click();`,
      humanEnv('7'),
    );

    const deltas = wheelDeltasX(events);
    const report = events.find((event) => event.kind === 'positions');
    const positions = JSON.parse(report?.detail ?? '{}') as { rtl: number };
    expect(deltas.length).toBeGreaterThan(0);
    expect(deltas.filter((delta) => delta >= 0)).toStrictEqual([]);
    expect(positions.rtl).toBe(GOAL[0]);
  });
});
