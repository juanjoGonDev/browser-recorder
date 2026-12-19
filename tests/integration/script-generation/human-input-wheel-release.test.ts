import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { InputRig } from '../../support/input-scenario.ts';
import { humanEnv, startInputRig } from '../../support/input-scenario.ts';

// The scroll listener the wheel probe keeps on an element lives in an isolated
// world, out of the page's reach, so the test counts what the runtime sends:
// every probe it arms must be released, whether or not the element has a clear
// point for the wheel.
const SCROLL_OFFSET_MS = 1500;
const RECORDED = { BROWSER_RECORDER_TIMING: 'recorded' };

const SPY = `const calls = [];
const priorSession = context.newCDPSession.bind(context);
context.newCDPSession = async (target) => {
  const session = await priorSession(target);
  const send = session.send.bind(session);
  session.send = (method, params) => {
    if (method === 'Runtime.callFunctionOn') {
      const name = /function (\\w+)/u.exec(params.functionDeclaration)?.[1] ?? '';
      if (name === 'armWheelProbe' || name === 'releaseWheelProbe') calls.push(name);
    }
    return send(method, params);
  };
  return session;
};`;

function countOf(lines: readonly string[], name: string): number {
  const listed = lines.find((line) => line.startsWith('calls '));
  const names = listed?.split(' ')[1]?.split(',') ?? [];
  return names.filter((call) => call === name).length;
}

describe('the wheel probe is released after every scroll step', () => {
  let rig: InputRig;

  beforeAll(async () => {
    rig = await startInputRig();
  });
  afterAll(async () => {
    await rig.close();
  });

  const scroll = (selector: string, env: Record<string, string>) =>
    rig.run(
      `await page.goto(${JSON.stringify(rig.server.urlFor('input-log-wheel.html'))});
      ${SPY}
      await step(rt.scroll(page, [page.locator(${JSON.stringify(selector)})], [0, 100]), ${String(SCROLL_OFFSET_MS)});
      console.log('calls ' + calls.join(','));
      rt.done();`,
      env,
    );

  describe.each([
    ['recorded', RECORDED],
    ['human', humanEnv('7')],
  ])('in %s mode', (_mode, env) => {
    it.each(['#list', '#wheelless', '#covered'])(
      'releases every probe it armed on %s',
      async (selector) => {
        const { lines } = await scroll(selector, env);

        expect(countOf(lines, 'armWheelProbe')).toBeGreaterThan(0);
        expect(countOf(lines, 'releaseWheelProbe')).toBe(
          countOf(lines, 'armWheelProbe'),
        );
      },
    );
  });
});
