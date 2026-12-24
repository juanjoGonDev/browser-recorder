import { describe, expect, it } from 'vitest';

import { runReplayCommand } from '../../../src/cli/application/run-replay-command.ts';
import type { CliCommand } from '../../../src/cli/domain/interpret-arguments.ts';
import {
  RECORDED_TIMING,
  humanTiming,
} from '../../../src/shared/domain/replay-timing.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { visibleIf } from '../../support/tui-fixtures.ts';
import {
  createFakeOutput,
  createFakeRun,
  createFakeServices,
  createFakeSignals,
  stepView,
  type FakeRun,
} from '../../support/cli-fakes.ts';
import type { RunView } from '../../../src/cli/application/ports/replay-command-services.ts';

type ReplayCommand = Extract<CliCommand, { kind: 'replay' }>;

const TARGET = (description: string) => ({
  locator: { kind: 'css', selector: '#x' },
  nth: null,
  framePath: [],
  description,
});

const EVENTS = [
  { kind: 'goto', offsetMs: 0, pageId: 'page1', url: 'https://example.com/' },
  {
    kind: 'click',
    offsetMs: 500,
    pageId: 'page1',
    target: TARGET('Save button'),
    button: 'left',
    modifiers: [],
  },
  {
    kind: 'fill',
    offsetMs: 900,
    pageId: 'page1',
    target: TARGET('Password'),
    value: 'hunter2',
    isSensitive: true,
  },
] as unknown as RecordingEvent[];

const CHOICES = [
  { slug: 'demo', name: 'Demo' },
  { slug: 'login', name: 'Login' },
  { slug: 'login-2', name: 'login' },
];

function command(overrides: Partial<ReplayCommand> = {}): ReplayCommand {
  return {
    kind: 'replay',
    query: 'demo',
    timing: RECORDED_TIMING,
    isHeadless: false,
    isJson: false,
    inputs: { pairs: [], file: null },
    ...overrides,
  };
}

function rig(options: { hasOutColor?: boolean; warnings?: string[] } = {}) {
  const run = createFakeRun(EVENTS, { warnings: options.warnings ?? [] });
  const services = createFakeServices(CHOICES, () => Promise.resolve(run));
  const output = createFakeOutput({
    hasOutColor: options.hasOutColor ?? false,
  });
  const signals = createFakeSignals();
  const execute = (replay: ReplayCommand = command()) =>
    runReplayCommand(replay, { services, output, signals });
  return { run, services, output, signals, execute };
}

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

async function settleLater<T>(promise: Promise<T>): Promise<T | 'pending'> {
  return Promise.race([
    promise,
    new Promise<'pending'>((resolve) => {
      setTimeout(() => {
        resolve('pending');
      }, 20);
    }),
  ]);
}

function succeed(run: FakeRun): void {
  run.emit(stepView(['running', 'pending', 'pending']));
  run.emit(stepView(['done', 'running', 'pending']));
  run.emit(stepView(['done', 'done', 'running']));
  run.finish({
    ...stepView(['done', 'done', 'done']),
    status: 'succeeded',
  });
  run.release();
}

describe('src/cli/application/run-replay-command.ts', () => {
  describe('inputs', () => {
    const peopleInput = {
      name: 'people',
      type: 'number',
      isRequired: true,
    } as const;

    function inputsRig() {
      const run = createFakeRun(EVENTS);
      const services = createFakeServices(CHOICES, () => Promise.resolve(run), {
        declarations: [peopleInput],
      });
      const output = createFakeOutput();
      const execute = (replay: ReplayCommand) =>
        runReplayCommand(replay, {
          services,
          output,
          signals: createFakeSignals(),
        });
      return { run, services, output, execute };
    }

    it('starts the replay with the resolved inputs, listed before the steps', async () => {
      const { run, services, output, execute } = inputsRig();
      const done = execute(
        command({
          inputs: { pairs: [{ name: 'people', value: '2' }], file: null },
        }),
      );
      await tick();
      succeed(run);
      expect(await done).toBe(0);
      expect(services.starts[0]?.options.inputs).toStrictEqual({
        values: { people: 2 },
        today: '2027-01-14',
      });
      expect(output.stdout().split('\n')[0]).toBe('inputs  people=2');
    });

    it('exits 130 at once when Ctrl+C arrives while the inputs file is read', async () => {
      const signals = createFakeSignals();
      const services = createFakeServices(CHOICES, () => {
        throw new Error('must not start');
      });
      const pending = new Promise<never>(() => undefined);
      const inputs = { pairs: [], file: '-' };
      const done = runReplayCommand(command({ inputs }), {
        services: { ...services, readInputFile: () => pending },
        output: createFakeOutput(),
        signals,
      });
      await tick();
      signals.emit('SIGINT');
      expect(await done).toBe(130);
    });

    it('keeps the signal exit code when the interrupted read then ends as invalid', async () => {
      const signals = createFakeSignals();
      const services = createFakeServices(CHOICES, () => {
        throw new Error('must not start');
      });
      const empty = {
        kind: 'invalid',
        message: 'The inputs file must hold one JSON object.',
      } as const;
      let finish: () => void = () => undefined;
      const read = new Promise<typeof empty>((resolve) => {
        finish = () => {
          resolve(empty);
        };
      });
      const done = runReplayCommand(
        command({ inputs: { pairs: [], file: '-' } }),
        {
          services: { ...services, readInputFile: () => read },
          output: createFakeOutput(),
          signals,
        },
      );
      await tick();
      signals.emit('SIGTERM');
      finish();
      expect(await done).toBe(143);
    });

    it('exits 2 without starting when an input is missing', async () => {
      const { services, output, execute } = inputsRig();
      expect(await execute(command())).toBe(2);
      expect(services.starts).toStrictEqual([]);
      expect(output.stderr()).toBe('Input "people" is required.\n');
    });
  });

  it('prints one line per step, then the success line, and exits 0', async () => {
    const { run, services, output, execute } = rig();
    services.clock.nowMs = 0;
    const done = execute();
    await tick();
    services.clock.nowMs = 4200;
    succeed(run);
    expect(await done).toBe(0);
    expect(output.stdout()).toBe(
      [
        '[1/3] goto https://example.com/ (100ms)',
        '[2/3] click Save button (200ms)',
        '[3/3] fill Password (300ms)',
        '✔ Demo replayed in 4.2s',
        '',
      ].join('\n'),
    );
    expect(output.stderr()).toBe('');
  });

  it('never prints a typed value', async () => {
    const { run, output, execute } = rig();
    const done = execute();
    await tick();
    succeed(run);
    await done;
    expect(output.stdout() + output.stderr()).not.toContain('hunter2');
  });

  it('prints each step once even when the final snapshot repeats them', async () => {
    const { run, output, execute } = rig();
    const done = execute();
    await tick();
    run.emit(stepView(['running', 'pending', 'pending']));
    run.emit(stepView(['running', 'pending', 'pending']));
    run.finish({ ...stepView(['done', 'done', 'done']), status: 'succeeded' });
    run.release();
    await done;
    expect(output.stdout().match(/\[1\/3\]/gu)).toHaveLength(1);
    expect(output.stdout().match(/\[3\/3\]/gu)).toHaveLength(1);
  });

  it('names the failing step on stderr with the script tail and exits 1', async () => {
    const { run, output, execute } = rig();
    const done = execute();
    await tick();
    run.emit(stepView(['done', 'running', 'pending']));
    run.finish({
      ...stepView(['done', 'running', 'pending']),
      status: 'failed',
      errorMessage: 'locator not found',
      stderrTail: ['stack line'],
    });
    run.release();
    expect(await done).toBe(1);
    expect(output.stderr()).toBe(
      '✖ Demo failed at step 2 (click): locator not found\n  stack line\n',
    );
    expect(output.stdout()).toContain('[2/3] click Save button');
    expect(output.stdout()).not.toContain('✔');
  });

  it('points at the run log on stderr after a failure', async () => {
    const { run, output, execute } = rig();
    const done = execute();
    await tick();
    run.finish({
      ...stepView(['done', 'running', 'pending']),
      status: 'failed',
      errorMessage: 'locator not found',
      runDirectory: '/library/demo/runs/2026-03-05T14-07-09-123Z',
    });
    run.release();
    expect(await done).toBe(1);
    expect(output.stderr()).toBe(
      '✖ Demo failed at step 2 (click): locator not found\n' +
        'Run log: /library/demo/runs/2026-03-05T14-07-09-123Z\n',
    );
    expect(output.stdout()).not.toContain('Run log');
  });

  it('stays silent about the run log on success and cancellation', async () => {
    const ok = rig();
    const okDone = ok.execute();
    await tick();
    ok.run.finish({
      ...stepView(['done', 'done', 'done']),
      status: 'succeeded',
      runDirectory: '/library/demo/runs/x',
    });
    ok.run.release();
    await okDone;
    const stopped = rig();
    const stoppedDone = stopped.execute();
    await tick();
    stopped.run.finish({
      ...stepView(['done', 'pending', 'pending']),
      status: 'cancelled',
      runDirectory: '/library/demo/runs/x',
    });
    stopped.run.release();
    await stoppedDone;
    expect(ok.output.stderr() + ok.output.stdout()).not.toContain('Run log');
    expect(stopped.output.stderr()).not.toContain('Run log');
  });

  it('prints no run log line when the failed run kept none', async () => {
    const { run, output, execute } = rig();
    const done = execute();
    await tick();
    run.finish({
      ...stepView(['done', 'running', 'pending']),
      status: 'failed',
      errorMessage: 'x',
    });
    run.release();
    await done;
    expect(output.stderr()).not.toContain('Run log');
  });

  it('reports a failure before any step without a step number', async () => {
    const { run, output, execute } = rig();
    const done = execute();
    await tick();
    run.finish({
      ...stepView(['pending', 'pending', 'pending']),
      status: 'failed',
      errorMessage: 'The replay exited with code 1.',
    });
    run.release();
    expect(await done).toBe(1);
    expect(output.stderr()).toBe(
      '✖ Demo failed: The replay exited with code 1.\n',
    );
  });

  it('promotes the first error line of the script when it failed before any step', async () => {
    const { run, output, execute } = rig();
    const done = execute();
    await tick();
    run.finish({
      ...stepView(['pending', 'pending', 'pending']),
      status: 'failed',
      errorMessage: 'The replay exited with code 1.',
      stderrTail: [
        'node:internal/process',
        'Error: browserType.launch: Executable does not exist',
        '    at launch (file.js:1:1)',
      ],
    });
    run.release();
    expect(await done).toBe(1);
    expect(output.stderr()).toBe(
      '✖ Demo failed: Error: browserType.launch: Executable does not exist\n' +
        '  node:internal/process\n' +
        '      at launch (file.js:1:1)\n',
    );
  });

  it('keeps the generic summary when no stderr line is an error', async () => {
    const { run, output, execute } = rig();
    const done = execute();
    await tick();
    run.finish({
      ...stepView(['pending', 'pending', 'pending']),
      status: 'failed',
      errorMessage: 'The replay exited with code 1.',
      stderrTail: ['some banner'],
    });
    run.release();
    expect(await done).toBe(1);
    expect(output.stderr()).toBe(
      '✖ Demo failed: The replay exited with code 1.\n  some banner\n',
    );
  });

  it('waits for the profile release before it returns', async () => {
    const { run, execute } = rig();
    const done = execute();
    await tick();
    run.finish({ ...stepView(['done', 'done', 'done']), status: 'succeeded' });
    expect(await settleLater(done)).toBe('pending');
    run.release();
    expect(await done).toBe(0);
  });

  it('keeps the warnings on stderr and still replays', async () => {
    const { run, output, execute } = rig({
      warnings: [
        'Brave is not installed here: replaying on the bundled Chromium.',
      ],
    });
    const done = execute();
    await tick();
    succeed(run);
    expect(await done).toBe(0);
    expect(output.stderr()).toBe(
      '! Brave is not installed here: replaying on the bundled Chromium.\n',
    );
    expect(output.stdout()).not.toContain('Brave');
  });

  it('prints the warnings of the script on stderr and still succeeds', async () => {
    const { run, output, execute } = rig();
    const done = execute();
    await tick();
    run.finish({
      ...stepView(['done', 'done', 'done']),
      status: 'succeeded',
      warnings: [
        'Stopped waiting for the network after 5 s; 2 requests were still in flight',
      ],
    });
    run.release();
    expect(await done).toBe(0);
    expect(output.stderr()).toBe(
      '! Stopped waiting for the network after 5 s; 2 requests were still in flight\n',
    );
    expect(output.stdout()).toContain('✔ Demo replayed');
    expect(output.stdout()).not.toContain('Stopped waiting');
  });

  it('prints the warning of a skipped hover on stderr and keeps the step line', async () => {
    const hoverWarning =
      'Skipped the hover of step 4: locator.hover: Timeout 2000ms exceeded.';
    const { run, output, execute } = rig();
    const done = execute();
    await tick();
    run.emit({
      ...stepView(['done', 'running', 'pending']),
      warnings: [hoverWarning],
    });
    run.finish({
      ...stepView(['done', 'done', 'done']),
      status: 'succeeded',
      warnings: [hoverWarning],
    });
    run.release();
    expect(await done).toBe(0);
    expect(output.stderr()).toBe(`! ${hoverWarning}\n`);
    expect(output.stdout()).not.toContain('Skipped the hover');
    expect(output.stdout()).toContain('✔ Demo replayed');
  });

  it('prints each script warning once, in order, after the launch warnings', async () => {
    const { run, output, execute } = rig({ warnings: ['launch note'] });
    const done = execute();
    await tick();
    run.emit({
      ...stepView(['done', 'running', 'pending']),
      warnings: ['early'],
    });
    run.finish({
      ...stepView(['done', 'done', 'done']),
      status: 'succeeded',
      warnings: ['early', 'late\u001b[31m'],
    });
    run.release();
    expect(await done).toBe(0);
    expect(output.stderr()).toBe('! launch note\n! early\n! late·[31m\n');
  });

  it('starts the replay with the timing and headless flag of the command', async () => {
    const { run, services, execute } = rig();
    const done = execute(
      command({
        timing: humanTiming({ minMs: 10, maxMs: 20 }),
        isHeadless: true,
        isJson: false,
      }),
    );
    await tick();
    succeed(run);
    await done;
    expect(services.starts).toStrictEqual([
      {
        slug: 'demo',
        options: {
          timing: humanTiming({ minMs: 10, maxMs: 20 }),
          isHeadless: true,
          canAskDialogs: false,
        },
      },
    ]);
  });

  it('exits 2 and starts nothing when no recording matches', async () => {
    const { services, output, execute } = rig();
    expect(await execute(command({ query: 'missing' }))).toBe(2);
    expect(services.starts).toStrictEqual([]);
    expect(output.stderr()).toContain('No recording matches "missing"');
    expect(output.stdout()).toBe('');
  });

  it('exits 2 and lists every candidate slug when the name is ambiguous', async () => {
    const { services, output, execute } = rig();
    expect(await execute(command({ query: 'LOGIN' }))).toBe(2);
    expect(services.starts).toStrictEqual([]);
    expect(output.stderr()).toContain('login');
    expect(output.stderr()).toContain('login-2');
  });

  it('reports a launch failure, with its text, and exits 1', async () => {
    const services = createFakeServices(CHOICES, () =>
      Promise.reject(
        new Error(
          'Chromium is not installed.\nInstall it with: npm exec -y --package=patchright@1.63.0 -- patchright install chromium',
        ),
      ),
    );
    const output = createFakeOutput();
    const signals = createFakeSignals();
    const code = await runReplayCommand(command(), {
      services,
      output,
      signals,
    });
    expect(code).toBe(1);
    expect(output.stderr()).toContain(
      '✖ demo failed: Chromium is not installed.',
    );
    expect(output.stderr()).toContain(
      'Install it with: npm exec -y --package=patchright@1.63.0 -- patchright install chromium',
    );
    expect(output.stdout()).toBe('');
  });

  it('cancels once on Ctrl+C and exits 130 even when the run then succeeds', async () => {
    const { run, output, signals, execute } = rig();
    const done = execute();
    await tick();
    signals.emit('SIGINT');
    signals.emit('SIGINT');
    expect(run.cancelCount()).toBe(1);
    run.finish({ ...stepView(['done', 'done', 'done']), status: 'succeeded' });
    run.release();
    expect(await done).toBe(130);
    expect(output.stderr()).toBe('■ Demo cancelled\n');
    expect(output.stdout()).not.toContain('✔');
  });

  it('exits 143 on SIGTERM and prints the cancel notice', async () => {
    const { run, output, signals, execute } = rig();
    const done = execute();
    await tick();
    signals.emit('SIGTERM');
    run.finish({
      ...stepView(['done', 'running', 'pending']),
      status: 'cancelled',
    });
    run.release();
    expect(await done).toBe(143);
    expect(output.stderr()).toBe('■ Demo cancelled\n');
  });

  it('exits 129 on SIGHUP and prints the cancel notice', async () => {
    const { run, output, signals, execute } = rig();
    const done = execute();
    await tick();
    signals.emit('SIGHUP');
    expect(run.cancelCount()).toBe(1);
    run.finish({
      ...stepView(['done', 'running', 'pending']),
      status: 'cancelled',
    });
    run.release();
    expect(await done).toBe(129);
    expect(output.stderr()).toBe('■ Demo cancelled\n');
  });

  it('cancels at once when the signal arrived while the replay was starting', async () => {
    const run = createFakeRun(EVENTS);
    const signals = createFakeSignals();
    const output = createFakeOutput();
    let startNow: () => void = () => undefined;
    const services = createFakeServices(
      CHOICES,
      () =>
        new Promise((resolve) => {
          startNow = () => {
            resolve(run);
          };
        }),
    );
    const done = runReplayCommand(command(), { services, output, signals });
    await tick();
    signals.emit('SIGINT');
    startNow();
    await tick();
    expect(run.cancelCount()).toBe(1);
    run.finish({
      ...stepView(['pending', 'pending', 'pending']),
      status: 'cancelled',
    });
    run.release();
    expect(await done).toBe(130);
  });

  it('stops listening for signals when it is done', async () => {
    const { run, signals, execute } = rig();
    const done = execute();
    await tick();
    succeed(run);
    await done;
    expect(signals.listenerCount()).toBe(0);
  });

  it('paints the summary only when color is on', async () => {
    const plain = rig();
    const plainDone = plain.execute();
    await tick();
    succeed(plain.run);
    await plainDone;
    const colored = rig({ hasOutColor: true });
    const coloredDone = colored.execute();
    await tick();
    succeed(colored.run);
    await coloredDone;
    expect(plain.output.stdout()).not.toContain('\u001b[');
    expect(colored.output.stdout()).toContain('\u001b[32m✔ Demo replayed');
  });

  describe('conditions', () => {
    const [gotoStep, saveStep, passwordStep] = EVENTS as [
      RecordingEvent,
      RecordingEvent,
      RecordingEvent,
    ];

    function view(
      statuses: readonly RunView['steps'][number]['status'][],
      lastStepIndex: number,
    ): RunView {
      return {
        ...stepView([]),
        steps: statuses.map((status, index) => ({
          index,
          status,
          elapsedMs: status === 'done' ? (index + 1) * 100 : null,
        })),
        lastStepIndex,
      };
    }

    async function replay(
      events: readonly RecordingEvent[],
      views: readonly RunView[],
    ): Promise<string> {
      const run = createFakeRun(events);
      const services = createFakeServices(CHOICES, () => Promise.resolve(run));
      const output = createFakeOutput({ hasOutColor: false });
      const done = runReplayCommand(command(), {
        services,
        output,
        signals: createFakeSignals(),
      });
      await tick();
      for (const each of views) run.emit(each);
      const last = views.at(-1) ?? stepView([]);
      run.finish({ ...last, status: 'succeeded' });
      run.release();
      expect(await done).toBe(0);
      return output.stdout();
    }

    it('numbers branch steps in run order and prints skipped ones without a time', async () => {
      const stdout = await replay(
        [gotoStep, visibleIf(200, [saveStep]), passwordStep],
        [
          view(['done', 'done', 'skipped', 'running'], 3),
          view(['done', 'done', 'skipped', 'done'], 3),
        ],
      );
      expect(stdout).toContain(
        [
          '[1/4] goto https://example.com/ (100ms)',
          '[2/4] if button "Accept" is visible within 5 s (200ms)',
          '[3/4] click Save button (skipped)',
          '[4/4] fill Password',
        ].join('\n'),
      );
    });

    it('prints a taken then branch in order, before the skipped else branch', async () => {
      const stdout = await replay(
        [gotoStep, visibleIf(200, [saveStep], [passwordStep])],
        [
          view(['done', 'running', 'pending', 'pending'], 1),
          view(['done', 'done', 'pending', 'skipped'], 1),
          view(['done', 'done', 'done', 'skipped'], 2),
        ],
      );
      expect(stdout).toContain(
        [
          '[1/4] goto https://example.com/ (100ms)',
          '[2/4] if button "Accept" is visible within 5 s',
          '[3/4] click Save button (300ms)',
          '[4/4] fill Password (skipped)',
        ].join('\n'),
      );
      expect(stdout.match(/\[3\/4\]/gu)).toHaveLength(1);
    });

    it('prints skipped steps at the end of the run, after the last marker', async () => {
      const stdout = await replay(
        [gotoStep, visibleIf(200, [saveStep])],
        [
          view(['done', 'running', 'pending'], 1),
          view(['done', 'done', 'skipped'], 1),
        ],
      );
      expect(stdout).toContain('[3/3] click Save button (skipped)\n');
      expect(stdout.match(/\[3\/3\]/gu)).toHaveLength(1);
    });
  });
});
