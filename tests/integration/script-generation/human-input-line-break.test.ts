import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig, PageEvent } from '../../support/input-scenario.ts';
import { humanEnv, startInputRig } from '../../support/input-scenario.ts';

// A line break is typed as Shift+Enter only into a field that has lines. In a
// single-line input inside a form the same chord submits the form, so the
// line break is not pressed there and the closing fill ends the value.
const MENU_ENTER = 'menu';
const VALUE = 'a\nb';
const RECORDED = { BROWSER_RECORDER_TIMING: 'recorded' };

const chordsOf = (events: readonly PageEvent[]): string[] =>
  events
    .filter((event) => event.kind === 'enter' && event.detail !== MENU_ENTER)
    .map((event) => event.detail);

describe('human line breaks by kind of field', () => {
  let rig: InputRig;

  beforeAll(async () => {
    rig = await startInputRig();
  });
  afterAll(async () => {
    await rig.close();
  });

  const fillInto = (selector: string): string =>
    `await page.goto(${JSON.stringify(rig.server.urlFor('input-log.html'))});
     await step(rt.fill(page.locator('${selector}'), ${JSON.stringify(VALUE)}), 5000);
     console.log('text ' + JSON.stringify(await page.locator('${selector}').evaluate((element) => element.value ?? element.innerText)));`;

  describe.each([
    ['human', humanEnv('7')],
    ['recorded', RECORDED],
  ])('in %s mode', (_mode, env) => {
    it('breaks the line of a contenteditable with Shift+Enter', async () => {
      const { events, lines } = await rig.run(fillInto('#rich'), env);

      expect(chordsOf(events)).toStrictEqual(['shift']);
      expect(lines).toContain(`text ${JSON.stringify(VALUE)}`);
    });

    it('presses no line break in a single-line input of a form, which stays unsubmitted', async () => {
      const { events } = await rig.run(fillInto('#single'), env);

      expect(chordsOf(events)).toStrictEqual([]);
      expect(events.filter((event) => event.kind === 'submit')).toStrictEqual(
        [],
      );
    });
  });
});
