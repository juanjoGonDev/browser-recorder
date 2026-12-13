import { describe, expect, it } from 'vitest';

import {
  applyExit,
  applyMessage,
  applyStderrLine,
  createReplayProgress,
  STDERR_TAIL_LINES,
} from '../../../src/replay/domain/replay-progress.ts';
import { parseProgressLine } from '../../../src/replay/domain/parse-progress-line.ts';

const OFFSETS = [0, 500, 1200];

describe('replay-progress', () => {
  it('starts running with every step pending and no drift', () => {
    const progress = createReplayProgress(OFFSETS);

    expect(progress.status).toBe('running');
    expect(progress.lastStepIndex).toBeNull();
    expect(progress.steps.map((step) => step.status)).toEqual([
      'pending',
      'pending',
      'pending',
    ]);
    expect(progress.steps[1]).toMatchObject({
      offsetMs: 500,
      elapsedMs: null,
      driftMs: null,
    });
  });

  it('tracks a human handoff and clears it when the replay resumes', () => {
    const paused = applyMessage(
      createReplayProgress(OFFSETS),
      parseProgressLine('::pause 1'),
    );
    const resumed = applyMessage(paused, parseProgressLine('::resume 1'));

    expect(paused).toMatchObject({ status: 'running', pausedStep: 1 });
    expect(resumed).toMatchObject({ status: 'running', pausedStep: null });
  });

  it('starts without warnings and keeps them in the order they arrive', () => {
    let progress = createReplayProgress(OFFSETS);
    expect(progress.warnings).toEqual([]);

    progress = applyMessage(progress, { kind: 'warning', message: 'first' });
    progress = applyMessage(progress, { kind: 'warning', message: 'second' });

    expect(progress.warnings).toEqual(['first', 'second']);
    expect(progress.status).toBe('running');
  });

  it('keeps the warnings when the replay still succeeds', () => {
    let progress = createReplayProgress(OFFSETS);
    progress = applyMessage(progress, { kind: 'warning', message: 'slow' });
    progress = applyExit(progress, 0, false);

    expect(progress.status).toBe('succeeded');
    expect(progress.warnings).toEqual(['slow']);
  });

  it('marks earlier steps done and computes drift for the running one', () => {
    let progress = createReplayProgress(OFFSETS);
    progress = applyMessage(progress, {
      kind: 'step',
      index: 0,
      elapsedMs: 12,
    });
    progress = applyMessage(progress, {
      kind: 'step',
      index: 1,
      elapsedMs: 540,
    });

    expect(progress.lastStepIndex).toBe(1);
    expect(progress.steps.map((step) => step.status)).toEqual([
      'done',
      'running',
      'pending',
    ]);
    expect(progress.steps[0]?.driftMs).toBe(12);
    expect(progress.steps[1]?.driftMs).toBe(40);
  });

  it('reports a negative drift when a step starts early', () => {
    const progress = applyMessage(createReplayProgress(OFFSETS), {
      kind: 'step',
      index: 2,
      elapsedMs: 1100,
    });

    expect(progress.steps[2]?.driftMs).toBe(-100);
  });

  it('leaves drift null when drift is not tracked, as in human timing', () => {
    const progress = applyMessage(
      createReplayProgress(OFFSETS, { isDriftTracked: false }),
      { kind: 'step', index: 1, elapsedMs: 4000 },
    );

    expect(progress.steps[1]).toMatchObject({
      status: 'running',
      elapsedMs: 4000,
      driftMs: null,
    });
  });

  it('still computes drift when it is tracked explicitly', () => {
    const progress = applyMessage(
      createReplayProgress(OFFSETS, { isDriftTracked: true }),
      { kind: 'step', index: 1, elapsedMs: 540 },
    );

    expect(progress.steps[1]?.driftMs).toBe(40);
  });

  it('keeps drift null when the marker carries no elapsed time', () => {
    const progress = applyMessage(createReplayProgress(OFFSETS), {
      kind: 'step',
      index: 1,
      elapsedMs: null,
    });

    expect(progress.steps[1]).toMatchObject({
      status: 'running',
      elapsedMs: null,
      driftMs: null,
    });
  });

  it('ignores a step index beyond the recorded steps but remembers it', () => {
    const progress = applyMessage(createReplayProgress(OFFSETS), {
      kind: 'step',
      index: 9,
      elapsedMs: 1,
    });

    expect(progress.steps).toHaveLength(3);
    expect(progress.lastStepIndex).toBe(9);
  });

  it('marks every step done on the done marker', () => {
    const progress = applyMessage(createReplayProgress(OFFSETS), {
      kind: 'done',
      elapsedMs: 2000,
    });

    expect(progress.steps.every((step) => step.status === 'done')).toBe(true);
  });

  it('records the error message and keeps the last step index', () => {
    let progress = applyMessage(createReplayProgress(OFFSETS), {
      kind: 'step',
      index: 1,
      elapsedMs: 500,
    });
    progress = applyMessage(progress, {
      kind: 'error',
      index: 1,
      message: 'locator gone',
    });

    expect(progress.errorMessage).toBe('locator gone');
    expect(progress.lastStepIndex).toBe(1);
  });

  it('ignores log messages', () => {
    const before = createReplayProgress(OFFSETS);

    expect(applyMessage(before, { kind: 'log', text: 'hi' })).toEqual(before);
  });

  it('keeps only the last stderr lines', () => {
    let progress = createReplayProgress(OFFSETS);
    for (let line = 0; line < STDERR_TAIL_LINES + 3; line += 1) {
      progress = applyStderrLine(progress, `line ${String(line)}`);
    }

    expect(progress.stderrTail).toHaveLength(STDERR_TAIL_LINES);
    expect(progress.stderrTail[0]).toBe('line 3');
    expect(progress.stderrTail.at(-1)).toBe(
      `line ${String(STDERR_TAIL_LINES + 2)}`,
    );
  });

  it('succeeds on exit code 0', () => {
    const progress = applyExit(createReplayProgress(OFFSETS), 0, false);

    expect(progress).toMatchObject({
      status: 'succeeded',
      exitCode: 0,
      errorMessage: null,
    });
  });

  it('fails on a non-zero exit and names the code when no error was sent', () => {
    const progress = applyExit(createReplayProgress(OFFSETS), 3, false);

    expect(progress.status).toBe('failed');
    expect(progress.exitCode).toBe(3);
    expect(progress.errorMessage).toContain('3');
  });

  it('keeps the script error message over the generic one', () => {
    let progress = applyMessage(createReplayProgress(OFFSETS), {
      kind: 'error',
      index: null,
      message: 'boom',
    });
    progress = applyExit(progress, 1, false);

    expect(progress).toMatchObject({ status: 'failed', errorMessage: 'boom' });
  });

  it('fails when the process was killed by a signal', () => {
    const progress = applyExit(createReplayProgress(OFFSETS), null, false);

    expect(progress.status).toBe('failed');
    expect(progress.exitCode).toBeNull();
  });

  it('is cancelled when the user asked to stop, whatever the exit code', () => {
    expect(applyExit(createReplayProgress(OFFSETS), 130, true).status).toBe(
      'cancelled',
    );
    expect(applyExit(createReplayProgress(OFFSETS), null, true).status).toBe(
      'cancelled',
    );
  });

  it('keeps the first script error and the step it names', () => {
    let progress = applyMessage(createReplayProgress(OFFSETS), {
      kind: 'error',
      index: 1,
      message: 'Blocked by F5',
    });
    progress = applyMessage(progress, {
      kind: 'error',
      index: 2,
      message: 'Target closed',
    });
    expect(progress).toMatchObject({
      errorMessage: 'Blocked by F5',
      errorStepIndex: 1,
    });
  });

  it('starts without an error step, block, navigations, requests or evidence', () => {
    expect(createReplayProgress(OFFSETS)).toMatchObject({
      errorStepIndex: null,
      block: null,
      navigations: { entries: [], droppedCount: 0 },
      requests: { entries: [], droppedCount: 0 },
      evidence: [],
    });
  });

  it('folds run markers into the snapshot and leaves the steps alone', () => {
    let progress = createReplayProgress(OFFSETS);
    progress = applyMessage(progress, {
      kind: 'navigation',
      step: 0,
      tab: 1,
      status: 200,
      method: 'GET',
      url: 'https://h.test/',
      atMs: 4,
    });
    progress = applyMessage(progress, {
      kind: 'block',
      step: 0,
      tab: 1,
      reason: 'status',
      status: 429,
      vendor: null,
      supportId: null,
      url: 'https://h.test/',
    });
    expect(progress.navigations.entries).toHaveLength(1);
    expect(progress.block).toMatchObject({ status: 429, reason: 'status' });
    expect(progress.steps.every((step) => step.status === 'pending')).toBe(
      true,
    );
  });

  describe('skipped branches', () => {
    const branchyOffsets = [0, 100, 200, 300, 400, 500];

    function replay(...lines: string[]) {
      return lines.reduce(
        (progress, line) => applyMessage(progress, parseProgressLine(line)),
        createReplayProgress(branchyOffsets),
      );
    }

    it('reads the skip marker and keeps an older parent reading it as a log', () => {
      expect(parseProgressLine('::skip 2 4')).toEqual({
        kind: 'skip',
        first: 2,
        last: 4,
      });
      expect(parseProgressLine('::skip 2')).toEqual({
        kind: 'log',
        text: '::skip 2',
      });
    });

    it('never turns a skipped step into done, by a later step or the end', () => {
      const progress = replay(
        '::step 1 100',
        '::skip 2 3',
        '::step 4 400',
        '::done 500',
      );
      expect(progress.steps.map((step) => step.status)).toEqual([
        'done',
        'done',
        'skipped',
        'skipped',
        'done',
        'done',
      ]);
    });

    it('skips only steps that have not run', () => {
      const progress = replay('::step 2 200', '::skip 1 3');
      expect(progress.steps.map((step) => step.status)).toEqual([
        'done',
        'done',
        'running',
        'skipped',
        'pending',
        'pending',
      ]);
    });
  });

  it('keeps the inspection the script reported and none before', () => {
    const initial = createReplayProgress([0, 100]);
    const inspected = applyMessage(
      initial,
      parseProgressLine('::inspect {"url":"https://x.test/"}'),
    );

    expect(initial.inspection).toBeNull();
    expect(inspected.inspection).toBe('{"url":"https://x.test/"}');
  });

  describe('pending dialog', () => {
    const ask = {
      kind: 'dialog',
      id: 2,
      dialogType: 'confirm',
      message: 'Sure?',
      defaultValue: '',
    } as const;

    it('starts without one and keeps the last ask until the run ends', () => {
      const started = createReplayProgress(OFFSETS);
      expect(started.pendingDialog).toBeNull();
      const asked = applyMessage(started, ask);
      expect(asked.pendingDialog).toEqual({
        id: 2,
        dialogType: 'confirm',
        message: 'Sure?',
        defaultValue: '',
      });
      expect(applyExit(asked, 1, false).pendingDialog).toBeNull();
    });
  });
});
