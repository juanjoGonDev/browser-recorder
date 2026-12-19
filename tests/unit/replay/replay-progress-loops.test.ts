import { describe, expect, it } from 'vitest';

import { parseProgressLine } from '../../../src/replay/domain/parse-progress-line.ts';
import {
  applyExit,
  applyMessage,
  createReplayProgress,
  type ReplayProgress,
} from '../../../src/replay/domain/replay-progress.ts';

// goto, repeat (4 below), its body (5, 6), a pick-first and the last click.
const OFFSETS = [0, 100, 200, 300, 400, 500, 600];

function fold(lines: readonly string[]): ReplayProgress {
  return lines.reduce(
    (progress, line) => applyMessage(progress, parseProgressLine(line)),
    createReplayProgress(OFFSETS),
  );
}

function statuses(progress: ReplayProgress): string[] {
  return progress.steps.map((step) => step.status);
}

describe('replay-progress loops and picks', () => {
  it('resets the body to pending at each iteration and counts them on the repeat', () => {
    const first = fold([
      '::step 0 0',
      '::step 1 100',
      '::iter 1 1 2 3',
      '::step 2 220',
      '::step 3 330',
      '::iter 1 2 2 3',
    ]);
    expect(statuses(first).slice(0, 4)).toEqual([
      'done',
      'running',
      'pending',
      'pending',
    ]);
    expect(first.steps[1]).toMatchObject({ iteration: 2 });
    expect(first.steps[2]).toMatchObject({ elapsedMs: null, driftMs: null });
  });

  it('keeps the repeat running while its body runs and finishes it after the body', () => {
    const inBody = fold(['::step 1 100', '::iter 1 1 2 3', '::step 3 330']);
    expect(statuses(inBody).slice(1, 4)).toEqual([
      'running',
      'done',
      'running',
    ]);
    const after = fold([
      '::step 1 100',
      '::iter 1 1 2 3',
      '::step 2 220',
      '::step 3 330',
      '::step 4 400',
    ]);
    expect(statuses(after).slice(1, 5)).toEqual([
      'done',
      'done',
      'done',
      'running',
    ]);
  });

  it('reports a body skipped when no iteration ran', () => {
    const progress = fold(['::step 1 100', '::skip 2 3', '::step 4 400']);
    expect(statuses(progress).slice(1, 5)).toEqual([
      'done',
      'skipped',
      'skipped',
      'running',
    ]);
    expect(progress.steps[1]?.iteration).toBeNull();
  });

  it('reports a pick-first that found nothing and was told to skip as skipped', () => {
    const progress = fold(['::step 4 400', '::skip 4 4', '::step 5 500']);
    expect(statuses(progress).slice(4, 6)).toEqual(['skipped', 'running']);
  });

  it('warns on an exhausted repeat set to continue and goes on to later steps', () => {
    const lines = [
      '::step 1 100',
      '::iter 1 3 2 3',
      '::warn "Step 2 repeated 3"',
      '::step 4 400',
      '::done 500',
    ];
    const progress = applyExit(fold(lines), 0, false);
    expect(progress.warnings).toEqual(['Step 2 repeated 3']);
    expect(progress.status).toBe('succeeded');
    expect(statuses(progress)[1]).toBe('done');
    expect(statuses(progress)[4]).toBe('done');
  });

  it('keeps the position and count of the candidate a pick chose', () => {
    const progress = fold(['::step 4 400', '::pick 4 3 7', '::step 5 500']);
    expect(progress.steps[4]).toMatchObject({
      status: 'done',
      pick: { position: 3, scanned: 7 },
    });
    expect(progress.steps[5]?.pick).toBeNull();
  });

  it('keeps the not-found outcome and its step through the failure', () => {
    const lines = [
      '::step 1 100',
      '::none 1 exhausted',
      '::error 1 "Repeated 3 times"',
    ];
    const progress = applyExit(fold(lines), 3, false);
    expect(progress.notFound).toEqual({ step: 1, reason: 'exhausted' });
    expect(progress).toMatchObject({ status: 'failed', exitCode: 3 });
    expect(createReplayProgress(OFFSETS).notFound).toBeNull();
  });

  it('keeps the steps that never ran pending when the replay is cancelled', () => {
    const lines = ['::step 1 100', '::iter 1 3 2 3', '::step 2 220'];
    const progress = applyExit(fold(lines), null, true);
    expect(progress.status).toBe('cancelled');
    expect(statuses(progress).slice(1, 4)).toEqual([
      'running',
      'running',
      'pending',
    ]);
  });
});
