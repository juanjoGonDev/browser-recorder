import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig } from '../../support/input-scenario.ts';
import { startInputRig } from '../../support/input-scenario.ts';

// A recorded fill ends its typing at its offset, so its last key is pressed
// right before the deadline of the lead. Every key must still come up again.
const FILL_OFFSET_MS = 2500;
const SETTLE_MS = 300;
const VALUE = 'hola mundo';
const RUNS = 3;
const RECORDED = { BROWSER_RECORDER_TIMING: 'recorded' };

describe('human typing in recorded mode', () => {
  let rig: InputRig;

  beforeAll(async () => {
    rig = await startInputRig();
  });
  afterAll(async () => {
    await rig.close();
  });

  it('sends one key down and one key up per character, the last one too', async () => {
    for (let run = 0; run < RUNS; run += 1) {
      const { events, lines } = await rig.run(
        `await page.goto(${JSON.stringify(rig.server.urlFor('input-log.html'))});
        await step(rt.fill(page.locator('#field'), ${JSON.stringify(VALUE)}), ${String(FILL_OFFSET_MS)});
        await new Promise((resolve) => setTimeout(resolve, ${String(SETTLE_MS)}));
        console.log('value ' + await page.locator('#field').inputValue());`,
        RECORDED,
      );

      const keys = events
        .filter((event) => event.kind === 'keydown' || event.kind === 'keyup')
        .map((event) => `${event.kind}:${event.detail}`);
      expect(keys).toStrictEqual(
        Array.from(VALUE).flatMap((key) => [`keydown:${key}`, `keyup:${key}`]),
      );
      expect(lines).toContain(`value ${VALUE}`);
    }
  }, 60_000);
});
