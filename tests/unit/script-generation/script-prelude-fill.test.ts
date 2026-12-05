import { describe, expect, it } from 'vitest';

import { scriptPrelude } from '../../../src/script-generation/domain/script-prelude.ts';
import { runNodeModule } from '../../support/run-node-module.ts';

const HUMAN_ENV = {
  BROWSER_RECORDER_TIMING: 'human',
  BROWSER_RECORDER_HUMAN_DELAY: '100-100',
  BROWSER_RECORDER_SEED: '7',
};

// A field that behaves like a text box; `dropsEuro` loses the euro sign the
// way a masked input would, `failsRead` cannot report its value.
const FAKES = String.raw`
import { EventEmitter } from 'node:events';
const waits = [];
const sleep = async (ms) => { waits.push(ms); };
// A fill is a plan: it is made, led at its step and then performed.
async function fillStep(box, value, offsetMs) {
  const plan = rt.fill(box, value);
  await rt.at(offsetMs, { input: plan });
  rt.mark(0);
  await plan.perform();
}
const ops = [];
function field({ dropsEuro = false, failsRead = false } = {}) {
  let text = 'stale';
  return {
    ops,
    click: async () => { ops.push('click'); },
    fill: async (value) => { ops.push('fill:' + JSON.stringify(value)); text = value; },
    pressSequentially: async (key) => {
      ops.push('type:' + JSON.stringify(key));
      if (!(dropsEuro && key === '€')) text += key;
    },
    press: async (chord) => {
      ops.push('press:' + chord);
      text += '\\n';
    },
    // A textarea: the only kind of field that takes a line break key.
    page: () => ({ locator: (selector) => selector }),
    and: () => ({ count: async () => 1 }),
    // The field stays on the page.
    count: async () => 1,
    inputValue: async () => { if (failsRead) throw new Error('no value'); return text; },
    read: () => text,
  };
}
const rt = createRuntime(new EventEmitter(), { sleep });
rt.start();
`;

function run(body: string, env: Record<string, string> = HUMAN_ENV) {
  return runNodeModule(`${scriptPrelude}\n${FAKES}\n${body}\n`, { env });
}

// The step marker comes first; the test's own report is the last line.
const reported = (stdout: string): unknown =>
  JSON.parse(stdout.trim().split('\n').at(-1) ?? '');

const typed = (ops: readonly string[]): string[] =>
  ops.filter((op) => op.startsWith('type:') || op.startsWith('press:'));

describe('src/script-generation/domain/script-prelude.ts fill', () => {
  it('only fills the value when the step has no time to type in', async () => {
    const result = await run(
      `const box = field(); await fillStep(box, 'hello', 0);
       console.log(JSON.stringify({ ops, text: box.read() }));`,
      { BROWSER_RECORDER_TIMING: 'recorded' },
    );
    expect(reported(result.stdout)).toStrictEqual({
      ops: ['fill:"hello"'],
      text: 'hello',
    });
  });

  it('types a recorded fill key by key when the step has the time', async () => {
    const result = await run(
      `const box = field(); await fillStep(box, 'hi', 3000);
       console.log(JSON.stringify({ ops, text: box.read() }));`,
      { BROWSER_RECORDER_TIMING: 'recorded' },
    );
    const outcome = reported(result.stdout) as {
      ops: string[];
      text: string;
    };
    expect(typed(outcome.ops)).toStrictEqual(['type:"h"', 'type:"i"']);
    expect(outcome.text).toBe('hi');
  });

  it('types a value with quotes, a newline (as Shift+Enter) and a euro sign key by key', async () => {
    const result = await run(
      `const value = 'a"b\\n€';
       const box = field(); await fillStep(box, value, 0);
       console.log(JSON.stringify({ ops, text: box.read(), isExact: box.read() === value }));`,
    );
    const outcome = reported(result.stdout) as {
      ops: string[];
      isExact: boolean;
    };
    expect(typed(outcome.ops)).toStrictEqual([
      'type:"a"',
      'type:"\\""',
      'type:"b"',
      'press:Shift+Enter',
      'type:"€"',
    ]);
    expect(outcome.isExact).toBe(true);
  });

  it('types an astral character as one key, not two halves', async () => {
    const result = await run(
      `const box = field(); await fillStep(box, 'x😀', 0);
       console.log(JSON.stringify(ops));`,
    );
    expect(typed(reported(result.stdout) as string[])).toStrictEqual([
      'type:"x"',
      'type:"😀"',
    ]);
  });

  it('reconciles with fill(value) when the typed text differs', async () => {
    const result = await run(
      `const box = field({ dropsEuro: true }); await fillStep(box, 'a€', 0);
       console.log(JSON.stringify({ last: ops.at(-1), text: box.read() }));`,
    );
    expect(reported(result.stdout)).toStrictEqual({
      last: 'fill:"a€"',
      text: 'a€',
    });
  });

  it('reconciles with fill(value) when the value cannot be read back', async () => {
    const result = await run(
      `const box = field({ failsRead: true }); await fillStep(box, 'ab', 0);
       console.log(JSON.stringify(ops.at(-1)));`,
    );
    expect(reported(result.stdout)).toBe('fill:"ab"');
  });

  it('prints a sensitive value nowhere', async () => {
    const result = await run(
      `const box = field({ dropsEuro: true });
       await fillStep(box, 'p@ss€word', 0);
       rt.done();`,
    );
    expect(result.stdout + result.stderr).not.toContain('p@ss');
    expect(result.stdout).toMatch(/^::step 0 \d+\n::done \d+\n$/u);
  });
});
