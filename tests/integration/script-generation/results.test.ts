import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { startFixtureServer } from '../../support/fixture-server.ts';
import type { FixtureServer } from '../../support/fixture-server.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';
import { resultRecording } from '../../support/result-recording.ts';
import { assertStep, extractStep } from '../../support/result-steps.ts';
import { runNodeModule } from '../../support/run-node-module.ts';
import type { NodeRun } from '../../support/run-node-module.ts';
import { createScratchDir } from '../../support/scratch-root.ts';
import { cssTarget } from '../../support/workflow-steps.ts';

const BASE_ENV = {
  BROWSER_RECORDER_HEADLESS: '1',
  BROWSER_RECORDER_USER_DATA_DIR: '',
  BROWSER_RECORDER_REAL_KEYCHAIN: '',
};
const OFFSET_MS = 100;

function visible(selector: string, windowMs = 500) {
  return {
    windowMs,
    predicate: {
      kind: 'element',
      target: cssTarget(selector),
      state: 'visible',
    },
  } as const;
}

function markersOf(run: NodeRun): Record<string, unknown>[] {
  return [...run.stdout.matchAll(/^::result (.+)$/gmu)].map(
    (match) => JSON.parse(match[1]) as Record<string, unknown>,
  );
}

const PRICE = extractStep(OFFSET_MS, {
  type: 'money',
  transforms: [{ kind: 'money', decimal: ',', group: '.' }],
});

describe('generated script with result steps', () => {
  let server: FixtureServer;
  let scratch: string;

  beforeAll(async () => {
    server = await startFixtureServer();
    scratch = createScratchDir('results-');
  });

  afterAll(async () => {
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  function execute(steps: readonly RecordingEvent[]): Promise<NodeRun> {
    const recording = resultRecording(server.urlFor('results.html'), steps);
    return runNodeModule(generateScript(recording), {
      directory: scratch,
      env: BASE_ENV,
      shouldCloseStdin: false,
    });
  }

  it('reports values, a list and assertions over them', async () => {
    const run = await execute([
      assertStep(OFFSET_MS, { condition: visible('#buy') }),
      PRICE,
      extractStep(OFFSET_MS, {
        name: 'sizes',
        target: cssTarget('.size'),
        multiple: { maxItems: 2 },
        transforms: [{ kind: 'trim' }],
      }),
      extractStep(OFFSET_MS, { name: 'late', target: cssTarget('#late') }),
      assertStep(OFFSET_MS, {
        name: 'isCheap',
        condition: {
          windowMs: 0,
          predicate: {
            kind: 'result',
            name: 'price',
            comparison: '<',
            value: { kind: 'literal', number: 1500 },
          },
        },
      }),
    ]);
    expect(run.exitCode).toBe(0);
    expect(markersOf(run).map((each) => [each['name'], each['value']])).toEqual(
      [
        ['isAvailable', true],
        ['price', { amount: 1234.56, currency: 'EUR' }],
        ['sizes', ['S', 'M']],
        ['late', 'ready'],
        ['isCheap', true],
      ],
    );
  });

  it('succeeds on a false assertion and an optional missing element', async () => {
    const run = await execute([
      assertStep(OFFSET_MS, { condition: visible('#gone') }),
      extractStep(OFFSET_MS, {
        target: cssTarget('#gone'),
        isRequired: false,
        windowMs: 200,
      }),
    ]);
    expect(run.exitCode).toBe(0);
    expect(markersOf(run).map((each) => each['status'])).toEqual([
      'false',
      'missing',
    ]);
  });

  it('stops on a false assertion and skips what follows', async () => {
    const run = await execute([
      assertStep(OFFSET_MS, {
        condition: visible('#gone'),
        onFalse: 'stop',
      }),
      PRICE,
    ]);
    expect(run.exitCode).toBe(0);
    expect(markersOf(run).map((each) => each['status'])).toEqual([
      'false',
      'skipped',
    ]);
    expect(run.stdout).toMatch(/^::done /mu);
  });

  it('exits 1, not 3, when a required element is not found', async () => {
    const run = await execute([
      extractStep(OFFSET_MS, { target: cssTarget('#gone'), windowMs: 200 }),
    ]);
    expect(run.exitCode).toBe(1);
    expect(markersOf(run)[0]).toMatchObject({ status: 'not-found' });
  });

  it('fails on a password field without printing its value', async () => {
    const run = await execute([
      extractStep(OFFSET_MS, {
        target: cssTarget('#pw'),
        source: { kind: 'value' },
      }),
    ]);
    expect(run.exitCode).toBe(1);
    expect(markersOf(run)[0]).toMatchObject({ code: 'sensitive-source' });
    expect(run.stdout).not.toContain('hunter2');
  });

  it('keeps the settled results when the run is cancelled', async () => {
    const recording = resultRecording(server.urlFor('results.html'), [
      PRICE,
      extractStep(OFFSET_MS, {
        name: 'gone',
        target: cssTarget('#gone'),
        windowMs: 20_000,
      }),
    ]);
    const run = await runNodeModule(generateScript(recording), {
      directory: scratch,
      env: BASE_ENV,
      shouldCloseStdin: false,
      reply: { afterOutput: '::step 3', text: 'abort\n' },
    });
    expect(run.exitCode).not.toBe(0);
    expect(
      markersOf(run).map((each) => [each['name'], each['status']]),
    ).toEqual([['price', 'ok']]);
  });

  it('adds no result code to a recording without results', () => {
    expect(generateScript(BASIC_RECORDING)).not.toContain('withResults');
  });
});
