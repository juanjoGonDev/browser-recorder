import { describe, expect, it } from 'vitest';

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
