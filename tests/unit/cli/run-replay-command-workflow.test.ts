import { describe, expect, it } from 'vitest';

import { runReplayCommand } from '../../../src/cli/application/run-replay-command.ts';
import type { RunView } from '../../../src/cli/application/ports/replay-command-services.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { clickAt } from '../../support/tui-fixtures.ts';
import {
  createFakeOutput,
  createFakeRun,
  createFakeServices,
  createFakeSignals,
  type FakeRun,
} from '../../support/cli-fakes.ts';
import { pickFirst, repeatUntil } from '../../support/workflow-steps.ts';

// repeat (1) of 12 at most, its body (2), a pick-first (3) and a click (4).
const EVENTS: RecordingEvent[] = [
  clickAt(0, 'Open'),
  repeatUntil(1, [clickAt(2, 'Next month')], { maxIterations: 12 }),
  pickFirst(3),
  clickAt(4, 'Confirm'),
];

type StepOverrides = Partial<NonNullable<RunView['steps']>[number]>;

function view(
  steps: readonly StepOverrides[],
  extra: Partial<RunView> = {},
): RunView {
  const reached = steps.filter((step) => step.status !== 'pending');
  return {
    status: 'running',
    steps: steps.map((step, index) => ({
      index,
      status: 'pending',
      elapsedMs: step.status === 'pending' ? null : (index + 1) * 100,
      ...step,
    })),
    lastStepIndex: reached.length === 0 ? null : reached.length - 1,
    errorMessage: null,
    warnings: [],
    stderrTail: [],
    runDirectory: null,
    ...extra,
  };
}

function rig() {
  const run = createFakeRun(EVENTS);
  const services = createFakeServices([{ slug: 'demo', name: 'Demo' }], () =>
    Promise.resolve(run),
  );
  const output = createFakeOutput();
  const execute = () =>
    runReplayCommand(
      {
        kind: 'replay',
        query: 'demo',
        timing: RECORDED_TIMING,
        isHeadless: false,
        isJson: false,
        inputs: { pairs: [], file: null },
      },
      { services, output, signals: createFakeSignals() },
    );
  return { run, output, execute };
}

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

function end(run: FakeRun, final: RunView): void {
  run.finish(final);
  run.release();
}

describe('src/cli/application/run-replay-command.ts loops and picks', () => {
  it('prints a repeat with its final count only once the loop is over, then its body', async () => {
    const { run, output, execute } = rig();
    const exit = execute();
    await tick();
    run.emit(
      view([
        { status: 'done' },
        { status: 'running', iteration: 2, isLooping: true },
        { status: 'running' },
        { status: 'pending' },
        { status: 'pending' },
      ]),
    );
    expect(output.stdout()).toBe('[1/5] click Open (100ms)\n');
    end(
      run,
      view(
        [
          { status: 'done' },
          { status: 'done', iteration: 3 },
          { status: 'done' },
          { status: 'done', pick: { position: 2, scanned: 31 } },
          { status: 'done' },
        ],
        { status: 'succeeded' },
      ),
    );
    expect(await exit).toBe(0);
    expect(output.stdout().split('\n')).toEqual([
      '[1/5] click Open (100ms)',
      expect.stringMatching(
        /^\[2\/5\] repeat until .* \(200ms\) repeat 3\/12$/u,
      ),
      '[3/5] click Next month (300ms)',
      expect.stringMatching(
        /^\[4\/5\] pick-first .* \(400ms\) picked 2 of 31$/u,
      ),
      '[5/5] click Confirm (500ms)',
      expect.stringMatching(/^✔ Demo replayed in /u),
      '',
    ]);
  });

  it('reports a skipped body and a skipped pick as skipped', async () => {
    const { run, output, execute } = rig();
    const exit = execute();
    await tick();
    end(
      run,
      view(
        [
          { status: 'done' },
          { status: 'done' },
          { status: 'skipped' },
          { status: 'skipped' },
          { status: 'done' },
        ],
        { status: 'succeeded' },
      ),
    );
    await exit;
    const lines = output.stdout().split('\n');
    expect(lines[2]).toBe('[3/5] click Next month (skipped)');
    expect(lines[3]).toMatch(/^\[4\/5\] pick-first .* \(skipped\)$/u);
  });

  it('exits with code 3 and names the exhausted repeat', async () => {
    const { run, output, execute } = rig();
    const exit = execute();
    await tick();
    end(
      run,
      view(
        [
          { status: 'done' },
          { status: 'running', iteration: 12 },
          { status: 'done' },
          { status: 'pending' },
          { status: 'pending' },
        ],
        {
          status: 'failed',
          lastStepIndex: 2,
          errorMessage: 'Repeated 12 times and the condition never held',
          notFound: { step: 1, reason: 'exhausted' },
        },
      ),
    );
    expect(await exit).toBe(3);
    expect(output.stderr()).toContain(
      'failed at step 2 (repeat): repeated 12 times and the condition never held',
    );
  });

  it('exits with code 3 and says no candidate matched', async () => {
    const { run, output, execute } = rig();
    const exit = execute();
    await tick();
    end(
      run,
      view(
        [
          { status: 'done' },
          { status: 'done' },
          { status: 'done' },
          { status: 'running' },
          { status: 'pending' },
        ],
        {
          status: 'failed',
          lastStepIndex: 3,
          errorMessage: 'No candidate matched the check',
          notFound: { step: 3, reason: 'none-found' },
        },
      ),
    );
    expect(await exit).toBe(3);
    expect(output.stderr()).toContain(
      'failed at step 4 (pick-first): none of the candidates matched',
    );
  });

  it('keeps exit code 1 for a technical error at a pick-first', async () => {
    const { run, output, execute } = rig();
    const exit = execute();
    await tick();
    end(
      run,
      view(
        [
          { status: 'done' },
          { status: 'done' },
          { status: 'done' },
          { status: 'running' },
          { status: 'pending' },
        ],
        {
          status: 'failed',
          lastStepIndex: 3,
          errorMessage: 'No candidate had a readable date (formats tried: iso)',
        },
      ),
    );
    expect(await exit).toBe(1);
    expect(output.stderr()).toContain('No candidate had a readable date');
  });
});
