import { randomBytes } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { serveAutomation } from '../../../src/composition/automation-server-wiring.ts';
import { createPublishedRuns } from '../../../src/composition/published-runs.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import {
  createFakeOutput,
  createFakeSignals,
} from '../../support/cli-fakes.ts';
import {
  SIGNAL,
  fakeLaunch,
  tools,
} from '../../support/mcp-recorder-tools-fixtures.ts';
import { resultRecord } from '../../support/result-records.ts';
import { extractStep } from '../../support/result-steps.ts';
import { clickAt, recordingWith } from '../../support/tui-fixtures.ts';

const RECORDING: Recording = {
  ...recordingWith([clickAt(0, 'Go'), extractStep(1, { name: 'echo' })]),
  inputs: [{ name: 'code', type: 'string', isRequired: true }],
};

function published(recording: Recording = RECORDING) {
  const fake = fakeLaunch('/runs/R1');
  const rig = tools({
    launch: () => Promise.resolve({ ...fake.launched, recording }),
    load: () => Promise.resolve(recording),
  });
  const runs = createPublishedRuns({
    tools: rig.tools,
    load: () => Promise.resolve(recording),
    publish: ['checkout-flow'],
    today: () => '2026-12-09',
  });
  return { runs, fake, rig };
}

describe('src/composition/published-runs.ts', () => {
  it('shows and runs only what was published', async () => {
    const { runs } = published();

    await expect(runs.list()).resolves.toMatchObject([
      { slug: 'checkout-flow', results: [{ name: 'echo' }] },
    ]);
    await expect(runs.describe('other')).resolves.toBeNull();
    await expect(runs.run('other', {}, SIGNAL)).resolves.toStrictEqual({
      kind: 'unknown',
    });
  });

  it('hides a recording that copies a real profile', async () => {
    const { runs } = published({
      ...RECORDING,
      browser: {
        browserId: 'chrome',
        profileMode: 'copy-of-real',
        sourceProfile: 'Default',
      },
    });

    await expect(runs.list()).resolves.toStrictEqual([]);
  });

  it('refuses bad input without a browser, naming no value', async () => {
    const { runs, rig } = published();

    await expect(
      runs.run('checkout-flow', { nope: 'zebra-77' }, SIGNAL),
    ).resolves.toMatchObject({ kind: 'invalid' });
    expect(rig.launches).toStrictEqual([]);
  });

  it('returns the redacted envelope of a run', async () => {
    const { runs, fake } = published();
    const pending = runs.run('checkout-flow', { code: 'zebra-77' }, SIGNAL);
    fake.finish({
      status: 'succeeded',
      exitCode: 0,
      results: [resultRecord({ name: 'echo', step: 1, value: 'hello' })],
    });

    await expect(pending).resolves.toMatchObject({
      kind: 'done',
      envelope: {
        resultsVersion: 1,
        runId: 'R1',
        status: 'succeeded',
        output: { echo: 'hello' },
        error: null,
      },
    });
  });
});

describe('src/composition/automation-server-wiring.ts', () => {
  const command = { host: '127.0.0.1', port: 0, publish: ['checkout-flow'] };

  function deps(env: Record<string, string | undefined>) {
    return {
      env,
      output: createFakeOutput(),
      signals: createFakeSignals(),
      runs: published().runs,
    };
  }

  it('refuses to start without a token and exits non-zero', async () => {
    const without = deps({});

    await expect(serveAutomation(command, without)).resolves.toBe(1);
    expect(without.output.stderr()).toContain('BROWSER_RECORDER_SERVER_TOKEN');
    expect(without.output.stdout()).toBe('');
  });

  it('listens, keeps the token out of its output and stops on a signal', async () => {
    const token = randomBytes(24).toString('hex');
    const env = { BROWSER_RECORDER_SERVER_TOKEN: token };
    const running = deps(env);

    const exit = serveAutomation(command, running);
    await expect.poll(() => running.output.stdout()).toContain('http://');
    const url = /http:\/\/\S+/u.exec(running.output.stdout())?.[0] ?? '';
    const response = await fetch(`${url}/v1/scripts`, {
      headers: { authorization: `Bearer ${token}` },
    });
    running.signals.emit('SIGINT');

    expect(response.status).toBe(200);
    await expect(exit).resolves.toBe(0);
    expect(running.output.stdout() + running.output.stderr()).not.toContain(
      token,
    );
    expect(env.BROWSER_RECORDER_SERVER_TOKEN).toBeUndefined();
  });
});
