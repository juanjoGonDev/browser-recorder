import { describe, expect, it } from 'vitest';

import type { DialogAsker } from '../../../src/cli/application/ports/dialog-asker.ts';
import { runReplayCommand } from '../../../src/cli/application/run-replay-command.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import {
  createFakeOutput,
  createFakeRun,
  createFakeServices,
  createFakeSignals,
  stepView,
  type FakeRun,
} from '../../support/cli-fakes.ts';

const EVENTS = [
  { kind: 'goto', offsetMs: 0, pageId: 'page1', url: 'https://example.com/' },
] as unknown as RecordingEvent[];

const COMMAND = {
  kind: 'replay' as const,
  query: 'demo',
  timing: RECORDED_TIMING,
  isHeadless: true,
  isJson: false,
  inputs: { pairs: [], file: null },
};

const WAITING = {
  id: 3,
  dialogType: 'confirm' as const,
  message: 'Sure?',
  defaultValue: '',
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function rig(dialogAsker?: DialogAsker) {
  const signals = createFakeSignals();
  const output = createFakeOutput();
  const run = createFakeRun(EVENTS);
  const services = createFakeServices([{ slug: 'demo', name: 'Demo' }], () =>
    Promise.resolve(run),
  );
  const done = runReplayCommand(COMMAND, {
    services,
    output,
    signals,
    ...(dialogAsker === undefined ? {} : { dialogAsker }),
  });
  return { run, services, done, signals, output };
}

async function finish(run: FakeRun): Promise<void> {
  await tick();
  run.finish(stepView(['done'], { status: 'succeeded' }));
  run.release();
}

describe('src/cli/application/run-replay-command.ts (dialogs)', () => {
  it('lets the script ask when a person can answer', async () => {
    const { run, services, done } = rig({
      ask: () => Promise.resolve({ action: 'dismiss', promptText: null }),
      close: () => undefined,
    });
    await finish(run);
    await done;
    expect(services.starts[0]?.options.canAskDialogs).toBe(true);
  });

  it('keeps the script from asking when nobody can answer', async () => {
    const { run, services, done } = rig();
    await finish(run);
    await done;
    expect(services.starts[0]?.options.canAskDialogs).toBe(false);
  });

  it('answers the waiting dialog through the run and closes the asker', async () => {
    let closes = 0;
    const { run, done } = rig({
      ask: () => Promise.resolve({ action: 'accept', promptText: 'Ana' }),
      close: () => {
        closes += 1;
      },
    });
    await tick();
    run.emit(
      stepView(['running'], {
        pendingDialog: {
          id: 3,
          dialogType: 'prompt',
          message: 'Name?',
          defaultValue: '',
        },
      }),
    );
    await tick();
    await finish(run);
    await done;
    expect(run.answers).toStrictEqual([
      { dialogId: 3, action: 'accept', promptText: 'Ana' },
    ]);
    expect(closes).toBe(1);
  });

  it('cancels the run and fails when the input ends while a dialog waits', async () => {
    const { run, done, output } = rig({
      ask: () => Promise.resolve(null),
      close: () => undefined,
    });
    await tick();
    run.emit(stepView(['running'], { pendingDialog: WAITING }));
    await tick();
    expect(run.cancelCount()).toBe(1);
    run.finish(stepView(['running'], { status: 'cancelled' }));
    run.release();
    await expect(done).resolves.toBe(1);
    expect(output.stderr()).toContain('input ended while a dialog was waiting');
  });

  it('cancels the run when Ctrl+C arrives while the person is being asked', async () => {
    let closes = 0;
    const { run, done, signals, output } = rig({
      ask: () => new Promise(() => undefined),
      close: () => {
        closes += 1;
      },
    });
    await tick();
    run.emit(stepView(['running'], { pendingDialog: WAITING }));
    await tick();
    signals.emit('SIGINT');
    expect(run.cancelCount()).toBe(1);
    run.finish(stepView(['running'], { status: 'cancelled' }));
    run.release();
    await expect(done).resolves.toBe(130);
    expect(closes).toBe(1);
    expect(output.stderr()).not.toContain('input ended');
  });
});
