import { describe, expect, it } from 'vitest';

import { buildRunLog } from '../../../src/replay-run-log/domain/build-run-log.ts';
import type { RunLogInput } from '../../../src/replay-run-log/domain/run-log.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { clickAt } from '../../support/tui-fixtures.ts';
import { pickFirst, repeatUntil } from '../../support/workflow-steps.ts';

const TYPED = 'Ada-Lovelace-7';
// goto-less recording: the repeat (0), its body (1), a pick-first (2).
const EVENTS: RecordingEvent[] = [
  repeatUntil(0, [clickAt(1, 'Next month')]),
  pickFirst(2, {
    where: { kind: 'element', state: 'visible' },
    action: { kind: 'fill', value: TYPED },
  }),
];

function input(overrides: Partial<RunLogInput> = {}): RunLogInput {
  return {
    recording: {
      slug: 'book',
      name: 'Book',
      browser: {
        browserId: 'bundled',
        profileMode: 'ephemeral',
        sourceProfile: null,
      },
      events: EVENTS,
    },
    timing: 'recorded',
    startedAt: new Date('2026-03-05T14:07:09.123Z'),
    durationMs: 900,
    outcome: 'succeeded',
    exitCode: 0,
    errorMessage: null,
    errorStepIndex: null,
    steps: [0, 1, 2].map((index) => ({
      index,
      status: 'done',
      elapsedMs: index * 100,
      driftMs: 0,
      iteration: null,
      pick: null,
    })),
    block: null,
    navigations: { entries: [], droppedCount: 0 },
    requests: { entries: [], droppedCount: 0 },
    evidence: [],
    warnings: [],
    stderrTail: [],
    ...overrides,
  };
}

describe('src/replay-run-log/domain/build-run-log.ts workflow steps', () => {
  it('keeps the iteration count of a repeat and the position of a pick', () => {
    const log = buildRunLog(
      input({
        steps: [
          {
            index: 0,
            status: 'done',
            elapsedMs: 0,
            driftMs: 0,
            iteration: 3,
            pick: null,
          },
          {
            index: 1,
            status: 'done',
            elapsedMs: 5,
            driftMs: 0,
            iteration: null,
            pick: null,
          },
          {
            index: 2,
            status: 'done',
            elapsedMs: 9,
            driftMs: 0,
            iteration: null,
            pick: { position: 2, scanned: 31 },
          },
        ],
      }),
    );
    expect(log.steps[0]).toMatchObject({ kind: 'repeat', iteration: 3 });
    expect(log.steps[1]).not.toHaveProperty('iteration');
    expect(log.steps[2]).toMatchObject({
      kind: 'pick-first',
      pick: { position: 2, scanned: 31 },
    });
    expect(log.notFound).toBeUndefined();
  });

  it('records the not-found step and why, apart from the error', () => {
    const log = buildRunLog(
      input({
        outcome: 'failed',
        exitCode: 3,
        errorMessage: 'Repeated 12 times and the condition never held',
        errorStepIndex: 0,
        notFound: { step: 0, reason: 'exhausted' },
      }),
    );
    expect(log.notFound).toEqual({ step: 0, reason: 'exhausted' });
    expect(log.exitCode).toBe(3);
    expect(log.error).toEqual({
      step: 0,
      message: 'Repeated 12 times and the condition never held',
    });
  });

  it('redacts the text a picked fill types from every free-text field', () => {
    const log = buildRunLog(
      input({
        outcome: 'failed',
        exitCode: 1,
        errorMessage: `Could not type ${TYPED}`,
        errorStepIndex: 2,
        warnings: [`typed ${TYPED}`],
      }),
    );
    expect(JSON.stringify(log)).not.toContain(TYPED);
    expect(log.error?.message).toContain('[redacted]');
  });
});
