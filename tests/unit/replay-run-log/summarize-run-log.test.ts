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
    });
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

  it('reads anything that is not a version 1 log as nothing', () => {
    for (const raw of [
      null,
      'run',
      log({ version: 2 }),
      log({ recording: { slug: 3 } }),
      log({ outcome: 'exploded' }),
      log({ durationMs: 'long' }),
      log({ error: { message: 5 } }),
    ]) {
      expect(summarizeRunLog(raw)).toBeNull();
    }
  });
});
