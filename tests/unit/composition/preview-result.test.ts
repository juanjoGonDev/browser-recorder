import { describe, expect, it } from 'vitest';

import type { InspectLaunch } from '../../../src/composition/inspect-launch.ts';
import { previewResult } from '../../../src/composition/preview-result.ts';
import { fakeLaunch } from '../../support/mcp-recorder-tools-fixtures.ts';
import { resultRecord } from '../../support/result-records.ts';
import { extractStep } from '../../support/result-steps.ts';
import {
  clickAt,
  passwordFill,
  recordingWith,
} from '../../support/tui-fixtures.ts';

const PASSWORD = 'p4ssw0rd-value';
const RECORDING = recordingWith([
  passwordFill(0, PASSWORD),
  extractStep(1, { name: 'echo' }),
  clickAt(2, 'Buy'),
]);

describe('src/composition/preview-result.ts', () => {
  it('runs headless up to the step and returns a redacted value', async () => {
    const fake = fakeLaunch(null);
    const runs: InspectLaunch[] = [];
    const pending = previewResult(
      (run) => {
        runs.push(run);
        return Promise.resolve(fake.launched);
      },
      { recording: RECORDING, index: 1 },
      new AbortController().signal,
    );
    fake.finish({
      status: 'succeeded',
      exitCode: 0,
      results: [resultRecord({ name: 'echo', step: 1, value: PASSWORD })],
    });

    await expect(pending).resolves.toBe('ok: echo  [redacted]');
    expect(runs[0]?.recording.events).toHaveLength(2);
    expect(runs[0]?.options.isHeadless).toBe(true);
  });

  it('refuses a step that is not a result', async () => {
    await expect(
      previewResult(
        () => Promise.reject(new Error('no')),
        { recording: RECORDING, index: 2 },
        new AbortController().signal,
      ),
    ).rejects.toThrow(/preview/u);
  });
});
