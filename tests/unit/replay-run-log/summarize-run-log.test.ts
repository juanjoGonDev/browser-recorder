import { describe, expect, it } from 'vitest';

import { summarizeRunLog } from '../../../src/replay-run-log/domain/summarize-run-log.ts';

function log(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 1,
    recording: { slug: 'login', name: 'Login' },
    startedAt: '2026-12-09T10:00:00.000Z',
    durationMs: 900,
    outcome: 'failed',
    error: { step: 1, message: 'Timeout waiting for the button.' },
    block: null,
    steps: [
      { index: 0, kind: 'goto', target: 'https://example.com/' },
      { index: 1, kind: 'click', target: 'Send' },
    ],
    warnings: ['A tab was closed early.', 7],
    stderrTail: ['secret stderr'],
    ...overrides,
  };
}

describe('src/replay-run-log/domain/summarize-run-log.ts', () => {
  it('keeps what a caller needs and leaves the rest of the log out', () => {
    expect(summarizeRunLog(log())).toStrictEqual({
      slug: 'login',
      name: 'Login',
      startedAt: '2026-12-09T10:00:00.000Z',
      durationMs: 900,
      outcome: 'failed',
      errorMessage: 'Timeout waiting for the button.',
      failedStep: { index: 1, kind: 'click', target: 'Send' },
      isBlocked: false,
      warnings: ['A tab was closed early.'],
      inputs: null,
      steps: { total: 2, done: 0, skipped: 0, notRun: 2 },
      skippedSteps: [],
      notFound: null,
    });
  });

  it('counts the steps by how they ended and lists the skipped ones', () => {
    const steps = [
      { index: 0, kind: 'goto', target: 'a', status: 'passed' },
      { index: 1, kind: 'if', target: 'b', status: 'passed' },
      { index: 2, kind: 'click', target: 'c', status: 'skipped' },
      { index: 3, kind: 'click', target: 'd', status: 'skipped' },
      { index: 4, kind: 'repeat', target: 'e', status: 'failed' },
      { index: 5, kind: 'click', target: 'f', status: 'not-run' },
    ];

    expect(summarizeRunLog(log({ steps }))).toMatchObject({
      steps: { total: 6, done: 2, skipped: 2, notRun: 2 },
      skippedSteps: [2, 3],
    });
  });

  it('lists at most 500 skipped steps', () => {
    const steps = Array.from({ length: 600 }, (_, index) => ({
      index,
      kind: 'click',
      target: 'x',
      status: 'skipped',
    }));

    const summary = summarizeRunLog(log({ steps }));

    expect(summary?.steps.skipped).toBe(600);
    expect(summary?.skippedSteps).toHaveLength(500);
  });

  it('reads the inputs of the run and what it did not find', () => {
    const summary = summarizeRunLog(
      log({
        inputs: { from: '2027-02-01', people: 2, pin: '•••', bad: { x: 1 } },
        notFound: { step: 1, reason: 'exhausted' },
      }),
    );

    expect(summary).toMatchObject({
      inputs: { from: '2027-02-01', people: 2, pin: '•••' },
      notFound: 'exhausted',
    });
    expect(summary?.inputs).not.toHaveProperty('bad');
    expect(
      summarizeRunLog(log({ notFound: { step: 1, reason: 'none-found' } })),
    ).toMatchObject({ notFound: 'none-found' });
    expect(
      summarizeRunLog(log({ notFound: { step: 1, reason: 'odd' }, inputs: 4 })),
    ).toMatchObject({ notFound: null, inputs: null });
  });

  it('reads a successful run and a block', () => {
    expect(
      summarizeRunLog(log({ outcome: 'succeeded', error: null })),
    ).toMatchObject({
      outcome: 'succeeded',
      errorMessage: null,
      failedStep: null,
    });
    expect(
      summarizeRunLog(
        log({
          block: { status: 403 },
          error: { step: null, message: 'Blocked.' },
        }),
      ),
    ).toMatchObject({ isBlocked: true, failedStep: null });
  });

  it('names no step when the failed index is not in the log', () => {
    expect(
      summarizeRunLog(log({ error: { step: 9, message: 'x' } })),
    ).toMatchObject({ failedStep: null });
  });

  it('reads anything that is not a version 1 or 2 log as nothing', () => {
    for (const raw of [
      null,
      'run',
      log({ version: 3 }),
      log({ recording: { slug: 3 } }),
      log({ outcome: 'exploded' }),
      log({ durationMs: 'long' }),
      log({ error: { message: 5 } }),
    ]) {
      expect(summarizeRunLog(raw)).toBeNull();
    }
  });
});
