import { describe, expect, it } from 'vitest';

import { recordingViewCall } from '../../../src/mcp-server/application/insight-handlers.ts';
import { runResult } from '../../../src/mcp-server/application/run-result.ts';
import { TOOLS } from '../../../src/mcp-server/domain/tool-catalog.ts';
import { summarizeRunLog } from '../../../src/replay-run-log/domain/summarize-run-log.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import {
  NOW,
  SIGNAL,
  fakeLaunch,
  tools,
} from '../../support/mcp-recorder-tools-fixtures.ts';
import { resultRecord } from '../../support/result-records.ts';
import { assertStep, extractStep } from '../../support/result-steps.ts';
import { passwordFill, recordingWith } from '../../support/tui-fixtures.ts';

const PASSWORD = 'p4ssw0rd-value';
const LITERAL = 'compared-literal-31';

const RECORDING: Recording = {
  ...recordingWith([
    passwordFill(0, PASSWORD),
    extractStep(1, { name: 'echo' }),
    assertStep(2, {
      name: 'hasText',
      condition: {
        windowMs: 5000,
        predicate: {
          kind: 'text',
          target: assertStep(0).condition.predicate['target' as never],
          match: { operator: 'contains', text: LITERAL },
        } as never,
      },
    }),
  ]),
  schemaVersion: 4,
};

const ECHO = resultRecord({
  name: 'echo',
  step: 1,
  value: `${PASSWORD} at https://shop.test/a?token=t0ken`,
});

async function replayed() {
  const fake = fakeLaunch();
  const rig = tools({
    launch: () => Promise.resolve({ ...fake.launched, recording: RECORDING }),
    load: () => Promise.resolve(RECORDING),
  });
  const pending = rig.tools.replay('checkout-flow', {
    isHeadless: true,
    timing: 'recorded',
    inputs: {},
    signal: SIGNAL,
  });
  fake.finish({ status: 'succeeded', exitCode: 0, results: [ECHO] });
  return { summary: await pending, rig };
}

describe('src/composition/mcp-recorder-tools.ts results', () => {
  it('returns redacted results of a replay', async () => {
    const { summary } = await replayed();

    expect(summary.results).toStrictEqual([
      { ...ECHO, value: '[redacted] at https://shop.test/a' },
    ]);
  });

  it('describes result names, kinds and types without compared literals', async () => {
    const { rig } = await replayed();

    const description = await rig.tools.describeRecording('checkout-flow');

    expect(description.results).toStrictEqual([
      { name: 'echo', kind: 'extract', type: 'string', step: 1 },
      { name: 'hasText', kind: 'assert', type: 'boolean', step: 2 },
    ]);
    const text = JSON.stringify(description);
    expect(text).not.toContain(LITERAL);
    expect(text).not.toContain(PASSWORD);
  });

  it('reads the results of the last saved run', () => {
    const log = {
      version: 2,
      recording: { slug: 'a', name: 'A' },
      startedAt: NOW.toISOString(),
      durationMs: 1,
      outcome: 'succeeded',
      error: null,
      results: [ECHO, { ...ECHO, status: 'made-up' }, 'junk'],
    };

    expect(summarizeRunLog(log)?.results).toStrictEqual([ECHO]);
  });

  it('views a recording without passwords or URL queries', async () => {
    const leaking: Recording = {
      ...RECORDING,
      startUrl: 'https://shop.test/start?token=t0ken',
      events: [
        {
          kind: 'goto',
          offsetMs: 0,
          pageId: 'page1',
          url: `https://shop.test/a?token=t0ken&q=${PASSWORD}`,
        },
        ...RECORDING.events,
        assertStep(3, {
          name: 'echoed',
          condition: {
            windowMs: 0,
            predicate: {
              kind: 'url',
              operator: 'contains',
              value: { kind: 'literal', text: PASSWORD },
              isCaseSensitive: false,
            },
          },
        }),
      ],
    };
    const rig = tools({ load: () => Promise.resolve(leaking) });

    const text = JSON.stringify(await rig.tools.viewRecording('checkout-flow'));

    expect(text).toContain('echoed');
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain('t0ken');
  });

  it('redacts the errors of a failed replay', async () => {
    const fake = fakeLaunch();
    const rig = tools({
      launch: () => Promise.resolve({ ...fake.launched, recording: RECORDING }),
      load: () => Promise.resolve(RECORDING),
    });
    const pending = rig.tools.replay('checkout-flow', {
      isHeadless: true,
      timing: 'recorded',
      inputs: {},
      signal: SIGNAL,
    });
    const message = `No ${PASSWORD} at https://shop.test/a?token=t0ken`;
    fake.finish({
      status: 'failed',
      exitCode: 1,
      errorMessage: message,
      errorStepIndex: 1,
      stderrTail: [message],
      results: [{ ...ECHO, status: 'error', value: null, message }],
    });

    const text = JSON.stringify(runResult(await pending));

    expect(text).toContain('[redacted]');
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain('t0ken');
  });

  it('does not echo an unreadable recording file in an error', async () => {
    const rig = tools({
      load: () => Promise.reject(new SyntaxError(`bad ${PASSWORD}`)),
    });

    const call = recordingViewCall(rig.tools, 'checkout-flow');

    await expect(call).rejects.toThrow(
      'The recording "checkout-flow" could not be read.',
    );
  });

  it('declares the result fields of both run tools', () => {
    const [replay, last] = ['replay_recording', 'get_last_run'].map(
      (name) => TOOLS.find((tool) => tool.name === name)?.outputSchema,
    );
    const fields = {
      properties: {
        resultsVersion: { const: 1 },
        results: { items: { additionalProperties: false } },
      },
    };

    expect(replay).toMatchObject(fields);
    expect(last).toMatchObject({
      properties: { run: { oneOf: [{ type: 'null' }, fields] } },
    });
  });
});
