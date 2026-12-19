import { afterEach, describe, expect, it, vi } from 'vitest';

import { startReplay } from '../../../src/replay/application/replay-runner.ts';
import type {
  ProcessSpawner,
  SpawnedProcess,
  SpawnRequest,
} from '../../../src/replay/application/ports/process-spawner.ts';
import { humanTiming } from '../../../src/shared/domain/replay-timing.ts';
import type { ReplayProgress } from '../../../src/replay/domain/replay-progress.ts';

const GRACE_MS = 3000;
const FORCE_KILL_MS = 2000;
const RECORDED_ENV = {
  BROWSER_RECORDER_TIMING: 'recorded',
  BROWSER_RECORDER_HUMAN_DELAY: '',
  BROWSER_RECORDER_RUN_DIR: '',
  BROWSER_RECORDER_INPUTS: '{}',
  BROWSER_RECORDER_ASK_DIALOGS: '',
  // Blanked for every replay, so the engine logs no typed key (S3).
  DEBUG: '',
  DEBUG_FILE: '',
};

interface FakeProcess extends SpawnedProcess {
  stdout(chunk: string): void;
  stderr(chunk: string): void;
  exit(code: number | null): void;
  readonly stdinWrites: string[];
  readonly kills: { count: number; forced: number };
}

function fakeProcess(): FakeProcess {
  const out: ((chunk: string) => void)[] = [];
  const err: ((chunk: string) => void)[] = [];
  const exits: ((code: number | null) => void)[] = [];
  const stdinWrites: string[] = [];
  const kills = { count: 0, forced: 0 };
  return {
    onStdout: (listener) => out.push(listener),
    onStderr: (listener) => err.push(listener),
    onExit: (listener) => exits.push(listener),
    writeStdin: (text) => stdinWrites.push(text),
    kill: (isForced) => {
      if (isForced === true) kills.forced += 1;
      else kills.count += 1;
    },
    stdout: (chunk) => {
      out.forEach((listener) => {
        listener(chunk);
      });
    },
    stderr: (chunk) => {
      err.forEach((listener) => {
        listener(chunk);
      });
    },
    exit: (code) => {
      exits.forEach((listener) => {
        listener(code);
      });
    },
    stdinWrites,
    kills,
  };
}

function setup(offsets: readonly number[] = [0, 400, 900]): {
  child: FakeProcess;
  requests: SpawnRequest[];
  run: ReturnType<typeof startReplay>;
} {
  const child = fakeProcess();
  const requests: SpawnRequest[] = [];
  const spawner: ProcessSpawner = {
    spawn: (request) => {
      requests.push(request);
      return child;
    },
  };
  const run = startReplay(
    { spawner, nodePath: '/usr/bin/node', cancelGraceMs: GRACE_MS },
    {
      scriptPath: '/repo/recordings/a b/script.mjs',
      cwd: '/repo',
      isHeadless: false,
      launchEnv: {},
      stepOffsetsMs: offsets,
    },
  );
  return { child, requests, run };
}

describe('startReplay', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('spawns node with the script as one argument and no shell', () => {
    const { requests } = setup();

    expect(requests).toEqual([
      {
        command: '/usr/bin/node',
        args: ['/repo/recordings/a b/script.mjs'],
        cwd: '/repo',
        env: RECORDED_ENV,
      },
    ]);
  });

  it('resumes only a paused step through the child control protocol', () => {
    const { child, run } = setup();
    const seen: ReplayProgress[] = [];
    run.subscribe((progress) => seen.push(progress));

    child.stdout('::pause 1\n');

    expect(seen.at(-1)).toMatchObject({ pausedStep: 1 });
    expect(run.resume()).toBe(true);
    expect(child.stdinWrites).toEqual(['continue 1\n']);
    expect(run.resume()).toBe(false);
    child.stdout('::resume 1\n');
    expect(seen.at(-1)).toMatchObject({ pausedStep: null });
  });

  it('exposes the latest replay snapshot to managed session observers', () => {
    const { child, run } = setup();
    child.stdout('::pause 1\n');

    expect(run.snapshot()).toMatchObject({ status: 'running', pausedStep: 1 });
  });

  it('sets the headless variable only when headless is requested', () => {
    const requests: SpawnRequest[] = [];
    const spawner: ProcessSpawner = {
      spawn: (request) => {
        requests.push(request);
        return fakeProcess();
      },
    };

    startReplay(
      { spawner, nodePath: 'node', cancelGraceMs: GRACE_MS },
      {
        scriptPath: 's',
        cwd: 'c',
        isHeadless: true,
        launchEnv: {},
        stepOffsetsMs: [],
      },
    );

    expect(requests[0]?.env).toEqual({
      ...RECORDED_ENV,
      BROWSER_RECORDER_HEADLESS: '1',
    });
  });

  it('hands the launch environment to the script next to the headless flag', () => {
    const requests: SpawnRequest[] = [];
    const spawner: ProcessSpawner = {
      spawn: (request) => {
        requests.push(request);
        return fakeProcess();
      },
    };

    startReplay(
      { spawner, nodePath: 'node', cancelGraceMs: GRACE_MS },
      {
        scriptPath: 's',
        cwd: 'c',
        isHeadless: true,
        launchEnv: {
          BROWSER_RECORDER_EXECUTABLE_PATH: '/fixture/Brave Browser',
          BROWSER_RECORDER_USER_DATA_DIR: '',
        },
        stepOffsetsMs: [],
      },
    );

    expect(requests[0]?.env).toEqual({
      BROWSER_RECORDER_EXECUTABLE_PATH: '/fixture/Brave Browser',
      BROWSER_RECORDER_USER_DATA_DIR: '',
      ...RECORDED_ENV,
      BROWSER_RECORDER_HEADLESS: '1',
    });
  });

  it('hands over the four browser variables verbatim, an empty value included', () => {
    const requests: SpawnRequest[] = [];
    const spawner: ProcessSpawner = {
      spawn: (request) => {
        requests.push(request);
        return fakeProcess();
      },
    };
    const launchEnv = {
      BROWSER_RECORDER_REAL_KEYCHAIN: '1',
      BROWSER_RECORDER_BROWSER_ARGS: '["--profile-directory=Profile 1"]',
      BROWSER_RECORDER_EXECUTABLE_PATH: '',
      BROWSER_RECORDER_USER_DATA_DIR: '/data/profiles/brave',
    };

    startReplay(
      { spawner, nodePath: 'node', cancelGraceMs: GRACE_MS },
      {
        scriptPath: 's',
        cwd: 'c',
        isHeadless: false,
        launchEnv,
        stepOffsetsMs: [],
      },
    );

    expect(requests[0]?.env).toEqual({ ...launchEnv, ...RECORDED_ENV });
  });

  it('never lets the launch environment turn headless off', () => {
    const requests: SpawnRequest[] = [];
    const spawner: ProcessSpawner = {
      spawn: (request) => {
        requests.push(request);
        return fakeProcess();
      },
    };

    startReplay(
      { spawner, nodePath: 'node', cancelGraceMs: GRACE_MS },
      {
        scriptPath: 's',
        cwd: 'c',
        isHeadless: true,
        launchEnv: { BROWSER_RECORDER_HEADLESS: '0' },
        stepOffsetsMs: [],
      },
    );

    expect(requests[0]?.env['BROWSER_RECORDER_HEADLESS']).toBe('1');
  });

  it('hands human timing to the script and never lets the launch env undo it', () => {
    const requests: SpawnRequest[] = [];
    const spawner: ProcessSpawner = {
      spawn: (request) => {
        requests.push(request);
        return fakeProcess();
      },
    };

    startReplay(
      { spawner, nodePath: 'node', cancelGraceMs: GRACE_MS },
      {
        scriptPath: 's',
        cwd: 'c',
        isHeadless: false,
        launchEnv: { BROWSER_RECORDER_TIMING: 'recorded' },
        timing: humanTiming({ minMs: 10, maxMs: 20 }),
        stepOffsetsMs: [],
      },
    );

    expect(requests[0]?.env).toEqual({
      BROWSER_RECORDER_RUN_DIR: '',
      BROWSER_RECORDER_ASK_DIALOGS: '',
      BROWSER_RECORDER_INPUTS: '{}',
      BROWSER_RECORDER_TIMING: 'human',
      BROWSER_RECORDER_HUMAN_DELAY: '10-20',
      DEBUG: '',
      DEBUG_FILE: '',
    });
  });

  it('forwards the seed of the parent environment', () => {
    const requests: SpawnRequest[] = [];
    const spawner: ProcessSpawner = {
      spawn: (request) => {
        requests.push(request);
        return fakeProcess();
      },
    };

    startReplay(
      {
        spawner,
        nodePath: 'node',
        cancelGraceMs: GRACE_MS,
        parentEnv: { BROWSER_RECORDER_SEED: '42' },
      },
      {
        scriptPath: 's',
        cwd: 'c',
        isHeadless: false,
        launchEnv: {},
        timing: humanTiming(),
        stepOffsetsMs: [],
      },
    );

    expect(requests[0]?.env['BROWSER_RECORDER_SEED']).toBe('42');
  });

  it('hands the inputs over the launch environment, with their day', () => {
    const requests: SpawnRequest[] = [];
    const spawner: ProcessSpawner = {
      spawn: (request) => {
        requests.push(request);
        return fakeProcess();
      },
    };

    startReplay(
      { spawner, nodePath: 'node', cancelGraceMs: GRACE_MS },
      {
        scriptPath: 's',
        cwd: 'c',
        isHeadless: false,
        launchEnv: { BROWSER_RECORDER_INPUTS: '{"pin":"shell"}' },
        stepOffsetsMs: [],
        inputs: { values: { people: 2 }, today: '2027-01-14' },
      },
    );

    expect(requests[0]?.env['BROWSER_RECORDER_INPUTS']).toBe('{"people":2}');
    expect(requests[0]?.env['BROWSER_RECORDER_TODAY']).toBe('2027-01-14');
  });

  it('reports no drift in human mode but keeps it in recorded mode', () => {
    const child = fakeProcess();
    const spawner: ProcessSpawner = { spawn: () => child };
    const run = startReplay(
      { spawner, nodePath: 'node', cancelGraceMs: GRACE_MS },
      {
        scriptPath: 's',
        cwd: 'c',
        isHeadless: false,
        launchEnv: {},
        timing: humanTiming(),
        stepOffsetsMs: [0, 400],
      },
    );
    const seen: ReplayProgress[] = [];
    run.subscribe((progress) => seen.push(progress));

    child.stdout('::step 1 410\n');

    expect(seen.at(-1)?.steps[1]).toMatchObject({
      status: 'running',
      elapsedMs: 410,
      driftMs: null,
    });
  });

  it('publishes progress as markers arrive, across chunk splits', () => {
    const { child, run } = setup();
    const seen: ReplayProgress[] = [];
    run.subscribe((progress) => seen.push(progress));

    child.stdout('::ste');
    child.stdout('p 1 410\r\n');

    expect(seen.at(-1)?.lastStepIndex).toBe(1);
    expect(seen.at(-1)?.steps[1]?.driftMs).toBe(10);
  });

  it('stops notifying after unsubscribe', () => {
    const { child, run } = setup();
    const listener = vi.fn();
    const unsubscribe = run.subscribe(listener);
    unsubscribe();

    child.stdout('::step 0 1\n');

    expect(listener).not.toHaveBeenCalled();
  });

  it('succeeds on exit code 0', async () => {
    const { child, run } = setup();
    child.stdout('::step 0 1\n::done 900\n');
    child.exit(0);

    const result = await run.finished;

    expect(result.status).toBe('succeeded');
    expect(result.steps.every((step) => step.status === 'done')).toBe(true);
  });

  it('fails with the step, script error and stderr tail', async () => {
    const { child, run } = setup();
    child.stdout('::step 1 400\n::error 1 "locator gone"\n');
    child.stderr('stack line 1\nstack line 2\n');
    child.exit(1);

    const result = await run.finished;

    expect(result).toMatchObject({
      status: 'failed',
      lastStepIndex: 1,
      exitCode: 1,
      errorMessage: 'locator gone',
      stderrTail: ['stack line 1', 'stack line 2'],
    });
  });

  it('flushes an unterminated final line on exit', async () => {
    const { child, run } = setup();
    child.stdout('::step 2 950');
    child.exit(1);

    expect((await run.finished).lastStepIndex).toBe(2);
  });

  it('fails without throwing when the spawner refuses to start', async () => {
    const spawner: ProcessSpawner = {
      spawn: () => {
        throw new Error('Replay script not found: /x/script.mjs');
      },
    };
    const run = startReplay(
      { spawner, nodePath: 'node', cancelGraceMs: GRACE_MS },
      {
        scriptPath: '/x/script.mjs',
        cwd: '/',
        isHeadless: false,
        launchEnv: {},
        stepOffsetsMs: [0],
      },
    );

    expect(await run.finished).toMatchObject({
      status: 'failed',
      errorMessage: 'Replay script not found: /x/script.mjs',
    });
    expect(run.isSpawned).toBe(false);
    await expect(run.cancel()).resolves.toBeUndefined();
  });

  it('says a started script was spawned', () => {
    const { run } = setup();
    expect(run.isSpawned).toBe(true);
  });

  it('asks the script to abort and does not kill if it exits in time', async () => {
    vi.useFakeTimers();
    const { child, run } = setup();

    const cancelled = run.cancel();
    expect(child.stdinWrites).toEqual(['abort\n']);
    child.exit(130);
    await cancelled;
    await vi.advanceTimersByTimeAsync(GRACE_MS * 2);

    expect(child.kills.count).toBe(0);
    expect((await run.finished).status).toBe('cancelled');
  });

  it('kills the child once the grace period passes', async () => {
    vi.useFakeTimers();
    const { child, run } = setup();

    const cancelled = run.cancel();
    await vi.advanceTimersByTimeAsync(GRACE_MS - 1);
    expect(child.kills.count).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(child.kills.count).toBe(1);
    child.exit(null);
    await cancelled;

    expect((await run.finished).status).toBe('cancelled');
  });

  it('escalates to a forced kill when the child ignores the first kill', async () => {
    vi.useFakeTimers();
    const { child, run } = setup();

    let isResolved = false;
    const cancelled = run.cancel().then(() => {
      isResolved = true;
    });
    await vi.advanceTimersByTimeAsync(GRACE_MS);
    expect(child.kills).toEqual({ count: 1, forced: 0 });
    await vi.advanceTimersByTimeAsync(FORCE_KILL_MS - 1);
    expect(child.kills.forced).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(child.kills.forced).toBe(1);
    child.exit(null);
    await cancelled;

    expect(isResolved).toBe(true);
  });

  it('never force-kills a child that exits after the first kill', async () => {
    vi.useFakeTimers();
    const { child, run } = setup();

    const cancelled = run.cancel();
    await vi.advanceTimersByTimeAsync(GRACE_MS);
    child.exit(null);
    await cancelled;
    await vi.advanceTimersByTimeAsync(FORCE_KILL_MS * 2);

    expect(child.kills.forced).toBe(0);
  });

  it('treats cancel after exit as a no-op', async () => {
    const { child, run } = setup();
    child.exit(0);
    await run.finished;

    await run.cancel();

    expect(child.stdinWrites).toEqual([]);
  });

  describe('run directory', () => {
    function spawnEnv(
      overrides: Partial<Parameters<typeof startReplay>[1]>,
      parentEnv: Record<string, string> = {},
    ): SpawnRequest['env'] | undefined {
      const requests: SpawnRequest[] = [];
      const spawner: ProcessSpawner = {
        spawn: (request) => {
          requests.push(request);
          return fakeProcess();
        },
      };
      startReplay(
        { spawner, nodePath: 'node', cancelGraceMs: GRACE_MS, parentEnv },
        {
          scriptPath: 's',
          cwd: 'c',
          isHeadless: false,
          launchEnv: {},
          stepOffsetsMs: [],
          ...overrides,
        },
      );
      return requests[0]?.env;
    }

    it('hands the run folder to the script', () => {
      const env = spawnEnv({ runDirectory: '/repo/recordings/a/runs/2026' });
      expect(env?.['BROWSER_RECORDER_RUN_DIR']).toBe(
        '/repo/recordings/a/runs/2026',
      );
    });

    it('sets the variable empty when there is no folder', () => {
      const env = spawnEnv({});
      expect(env).toHaveProperty('BROWSER_RECORDER_RUN_DIR', '');
    });

    it('never takes the value from the shell or from the launch environment', () => {
      const shell = { BROWSER_RECORDER_RUN_DIR: '/from/the/shell' };
      expect(spawnEnv({}, shell)?.['BROWSER_RECORDER_RUN_DIR']).toBe('');
      const launchEnv = { BROWSER_RECORDER_RUN_DIR: '/from/the/browser' };
      expect(
        spawnEnv({ launchEnv, runDirectory: '/real' }, shell)?.[
          'BROWSER_RECORDER_RUN_DIR'
        ],
      ).toBe('/real');
    });
  });

  describe('dialog asks', () => {
    const askLine = `::dialog 4 ${JSON.stringify({
      dialogType: 'prompt',
      message: 'Name?',
      defaultValue: 'x',
    })}\n`;

    function setupAsking(
      canAskDialogs: boolean,
      parentEnv: Record<string, string> = {},
    ) {
      const child = fakeProcess();
      const requests: SpawnRequest[] = [];
      const run = startReplay(
        {
          spawner: {
            spawn: (request) => {
              requests.push(request);
              return child;
            },
          },
          nodePath: 'node',
          cancelGraceMs: GRACE_MS,
          parentEnv,
        },
        {
          scriptPath: 's',
          cwd: 'c',
          isHeadless: false,
          launchEnv: {},
          stepOffsetsMs: [],
          canAskDialogs,
        },
      );
      return { child, requests, run };
    }

    it('lets the script ask only when the caller can answer', () => {
      expect(
        setupAsking(true).requests[0]?.env['BROWSER_RECORDER_ASK_DIALOGS'],
      ).toBe('1');
      expect(
        setupAsking(false, { BROWSER_RECORDER_ASK_DIALOGS: '1' }).requests[0]
          ?.env['BROWSER_RECORDER_ASK_DIALOGS'],
      ).toBe('');
    });

    it('shows the ask to listeners and writes the answer to stdin once', () => {
      const { child, run } = setupAsking(true);
      const seen: ReplayProgress[] = [];
      run.subscribe((progress) => seen.push(progress));
      child.stdout(askLine);
      expect(seen.at(-1)?.pendingDialog).toMatchObject({
        id: 4,
        message: 'Name?',
      });
      run.answerDialog({ dialogId: 4, action: 'accept', promptText: 'Ana' });
      run.answerDialog({ dialogId: 4, action: 'dismiss', promptText: null });
      expect(child.stdinWrites).toEqual([
        'dialog 4 {"action":"accept","promptText":"Ana"}\n',
      ]);
      expect(seen.at(-1)?.pendingDialog).toBeNull();
    });

    it('writes nothing when no dialog waits', () => {
      const { child, run } = setupAsking(true);
      run.answerDialog({ dialogId: 4, action: 'accept', promptText: null });
      expect(child.stdinWrites).toEqual([]);
    });

    it('ignores an answer meant for another dialog', () => {
      const { child, run } = setupAsking(true);
      child.stdout(askLine);
      run.answerDialog({ dialogId: 3, action: 'accept', promptText: 'Ana' });
      expect(child.stdinWrites).toEqual([]);
      run.answerDialog({ dialogId: 4, action: 'accept', promptText: 'Ana' });
      expect(child.stdinWrites).toHaveLength(1);
    });
  });
});
