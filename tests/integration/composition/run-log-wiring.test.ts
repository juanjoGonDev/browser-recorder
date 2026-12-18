import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LaunchPlan } from '../../../src/composition/browser-launch-plan.ts';
import { launchReplay } from '../../../src/composition/launch-replay.ts';
import type { ReplayLaunchDeps } from '../../../src/composition/launch-replay.ts';
import { createNodeRunLogStore } from '../../../src/replay-run-log/adapters/node-run-log-store.ts';
import { createRunLogService } from '../../../src/replay-run-log/application/run-log-service.ts';
import type { ReplayProgress } from '../../../src/replay/domain/replay-progress.ts';
import { atomicWriteFile } from '../../../src/script-library/adapters/atomic-write-file.ts';
import { createFileSystemRecordingRepository } from '../../../src/script-library/adapters/file-system-recording-repository.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import { BRAVE_CHOICE, BRAVE_TARGET } from '../../support/browser-fixtures.ts';
import { createFakeSpawner } from '../../support/composition-fakes.ts';
import { recordingOf } from '../../support/golden-recordings.ts';

const SECRET = 's3cret-Value';
const TARGET = {
  locator: { kind: 'label', text: 'Password' },
  nth: null,
  framePath: [],
  description: 'Password',
} as const;
const RECORDING = recordingOf(
  [
    {
      kind: 'goto',
      offsetMs: 0,
      pageId: 'page1',
      url: 'https://shop.test/login?token=abc',
    },
    {
      kind: 'fill',
      offsetMs: 300,
      pageId: 'page1',
      target: TARGET,
      value: SECRET,
      isSensitive: true,
    },
  ],
  { slug: 'demo', browser: BRAVE_CHOICE },
);
const OPTIONS = { timing: RECORDED_TIMING, isHeadless: true };
const BLOCK_LINE =
  '::block {"step":0,"tab":1,"reason":"signature","status":200,"vendor":"F5","supportId":"1234567890123","url":"https://shop.test/login?token=abc","ms":845}';

describe('src/composition/run-log-wiring.ts through launchReplay', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'run-log-wiring-'));
    mkdirSync(path.join(root, 'demo'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function setup(
    overrides: { planFailure?: Error; isRunLogOff?: boolean } = {},
  ) {
    const spawner = createFakeSpawner();
    const repository = createFileSystemRecordingRepository({ root });
    const release = vi.fn(() => Promise.resolve());
    const plan: LaunchPlan = {
      choice: BRAVE_CHOICE,
      target: BRAVE_TARGET,
      warnings: [],
      release,
    };
    const clock = { nowMs: Date.parse('2026-03-05T14:07:09.123Z') };
    const runLog = createRunLogService({
      store: createNodeRunLogStore({
        runsPathOf: (slug) => repository.runsPath(slug),
        atomicWrite: atomicWriteFile,
      }),
      now: () => new Date(clock.nowMs),
    });
    const deps: ReplayLaunchDeps = {
      library: { regenerateScript: () => Promise.resolve(RECORDING) },
      planner: {
        forReplay: () =>
          overrides.planFailure
            ? Promise.reject(overrides.planFailure)
            : Promise.resolve(plan),
      },
      installation: { isInstalled: () => Promise.resolve(true) },
      replay: {
        spawner,
        nodePath: '/usr/bin/node',
        cancelGraceMs: 3000,
        cwd: '/pkg',
        scriptPathOf: (slug) => repository.scriptPath(slug),
        parentEnv: {},
        ...(overrides.isRunLogOff === true ? {} : { runLog }),
      },
    };
    return { deps, spawner, clock };
  }

  const runFolders = (): string[] => {
    const runs = path.join(root, 'demo', 'runs');
    return existsSync(runs) ? readdirSync(runs) : [];
  };

  it('reserves the folder right before the spawn and hands it to the script and the caller', async () => {
    const { deps, spawner } = setup();
    const launched = await launchReplay(deps, 'demo', OPTIONS);
    const [name] = runFolders();
    const expected = path.join(root, 'demo', 'runs', name);
    expect(name).toBe('2026-03-05T14-07-09-123Z');
    expect(spawner.children[0].request.env['BROWSER_RECORDER_RUN_DIR']).toBe(
      expected,
    );
    expect(launched.runDirectory).toBe(expected);
  });

  it('creates no folder when the launch fails before the spawn', async () => {
    const { deps, spawner } = setup({ planFailure: new Error('no browser') });
    await expect(launchReplay(deps, 'demo', OPTIONS)).rejects.toThrow(
      'no browser',
    );
    expect(runFolders()).toStrictEqual([]);
    expect(existsSync(path.join(root, 'demo', 'runs'))).toBe(false);
    expect(spawner.children).toHaveLength(0);
  });

  it('removes the folder again when the spawner refuses to start', async () => {
    const { deps } = setup();
    const refusing = {
      spawn: () => {
        throw new Error('script missing');
      },
    };
    const launched = await launchReplay(
      { ...deps, replay: { ...deps.replay, spawner: refusing } },
      'demo',
      OPTIONS,
    );
    const progress = await launched.live.finished;
    expect(progress.status).toBe('failed');
    expect(runFolders()).toStrictEqual([]);
    expect(launched.runDirectory).toBeNull();
  });

  it('writes run.json before the final snapshot is delivered, and forwards only running ones', async () => {
    const { deps, spawner, clock } = setup();
    const launched = await launchReplay(deps, 'demo', OPTIONS);
    const seen: ReplayProgress['status'][] = [];
    launched.live.subscribe((progress) => seen.push(progress.status));
    const child = spawner.children[0];
    child.stdout('::step 0 5\n::step 1 310\n::done 600\n');
    clock.nowMs += 1500;
    child.exit(0);
    const progress = await launched.live.finished;
    const file = path.join(
      runFolders().map((name) => path.join(root, 'demo', 'runs', name))[0] ??
        '',
      'run.json',
    );
    const log = JSON.parse(readFileSync(file, 'utf8')) as Record<
      string,
      unknown
    >;
    expect(progress.status).toBe('succeeded');
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((status) => status === 'running')).toBe(true);
    expect(log).toMatchObject({
      outcome: 'succeeded',
      exitCode: 0,
      durationMs: 1500,
      timing: 'recorded',
      recording: { slug: 'demo' },
    });
    expect(
      (log['steps'] as { status: string }[]).map((step) => step.status),
    ).toStrictEqual(['passed', 'passed']);
  });

  it('forwards the progress snapshot and repeat handoff through the run-log wrapper', async () => {
    const { deps, spawner } = setup();
    const launched = await launchReplay(deps, 'demo', OPTIONS);
    const child = spawner.children[0];
    child.stdout('::pause 0\n');

    expect(launched.live.snapshot().pausedStep).toBe(0);
    expect(launched.live.resume()).toBe(true);
    expect(child.stdin).toContain('continue 0\n');

    child.stdout('::step 0 1\n::done 2\n');
    child.exit(0);
    await expect(launched.live.finished).resolves.toMatchObject({
      status: 'succeeded',
      pausedStep: null,
    });
  });

  it('records a block with its evidence, the first error and no typed value or token', async () => {
    const { deps, spawner } = setup();
    const launched = await launchReplay(deps, 'demo', OPTIONS);
    const child = spawner.children[0];
    child.stdout(
      `::step 0 3\n${BLOCK_LINE}\n::error 0 "Blocked by F5 at https://shop.test/login (HTTP 200, support ID 1234567890123) ${SECRET}"\n` +
        '::evidence {"tab":1,"screenshot":"page-1.png","html":"page-1.html","isHtmlTruncated":false}\n::error 0 "Target closed"\n',
    );
    child.exit(1);
    const progress = await launched.live.finished;
    const folder = path.join(root, 'demo', 'runs', runFolders()[0] ?? '');
    const text = readFileSync(path.join(folder, 'run.json'), 'utf8');
    const log = JSON.parse(text) as {
      block: unknown;
      error: unknown;
      evidence: unknown;
      outcome: string;
      steps: { status: string }[];
    };
    expect(progress.status).toBe('failed');
    expect(log.outcome).toBe('failed');
    expect(log.block).toMatchObject({
      vendor: 'F5',
      supportId: '1234567890123',
      url: 'https://shop.test/login',
    });
    expect(log.error).toStrictEqual({
      step: 0,
      message:
        'Blocked by F5 at https://shop.test/login (HTTP 200, support ID 1234567890123) [redacted]',
    });
    expect(log.evidence).toStrictEqual([
      {
        tab: 1,
        screenshot: 'page-1.png',
        html: 'page-1.html',
        isHtmlTruncated: false,
      },
    ]);
    expect(log.steps.map((step) => step.status)).toStrictEqual([
      'failed',
      'not-run',
    ]);
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain('token=abc');
  });

  it('lists the supplied inputs masked and redacts a text one from the log', async () => {
    const { deps, spawner } = setup();
    const supplied = 'pin-4321';
    const launched = await launchReplay(deps, 'demo', {
      ...OPTIONS,
      inputs: { values: { pin: supplied, people: 2 }, today: '2027-01-14' },
    });
    spawner.children[0].stdout(`::step 0 3\n::error 0 "typed ${supplied}"\n`);
    spawner.children[0].exit(1);
    await launched.live.finished;
    const folder = path.join(root, 'demo', 'runs', runFolders()[0] ?? '');
    const text = readFileSync(path.join(folder, 'run.json'), 'utf8');
    expect(JSON.parse(text)).toMatchObject({
      inputs: { pin: '•••', people: 2 },
      error: { step: 0, message: 'typed [redacted]' },
    });
    expect(text).not.toContain(supplied);
  });

  it('records a cancelled run: aborts the child and logs cancelled', async () => {
    const { deps, spawner } = setup();
    const launched = await launchReplay(deps, 'demo', OPTIONS);
    const child = spawner.children[0];
    child.stdout('::step 0 3\n');
    const cancelling = launched.live.cancel();
    expect(child.stdin).toContain('abort\n');
    child.exit(null);
    await cancelling;
    const progress = await launched.live.finished;
    const folder = path.join(root, 'demo', 'runs', runFolders()[0] ?? '');
    const log = JSON.parse(
      readFileSync(path.join(folder, 'run.json'), 'utf8'),
    ) as { outcome: string };
    expect(progress.status).toBe('cancelled');
    expect(log.outcome).toBe('cancelled');
  });

  it('writes run.json before cancel resolves, without awaiting finished', async () => {
    const { deps, spawner } = setup();
    const launched = await launchReplay(deps, 'demo', OPTIONS);
    const child = spawner.children[0];
    child.stdout('::step 0 3\n');
    const cancelling = launched.live.cancel();
    child.exit(null);
    await cancelling;
    const folder = path.join(root, 'demo', 'runs', runFolders()[0] ?? '');
    const log = JSON.parse(
      readFileSync(path.join(folder, 'run.json'), 'utf8'),
    ) as { outcome: string };
    expect(log.outcome).toBe('cancelled');
  });

  it('writes run.json before a late cancel resolves when the child already exited', async () => {
    const { deps, spawner } = setup();
    const launched = await launchReplay(deps, 'demo', OPTIONS);
    const child = spawner.children[0];
    child.stdout('::step 0 3\n');
    child.exit(0);
    await launched.live.cancel();
    const folder = path.join(root, 'demo', 'runs', runFolders()[0] ?? '');
    expect(existsSync(path.join(folder, 'run.json'))).toBe(true);
  });

  it('adds a warning, not a failure, when the log cannot be saved', async () => {
    const { deps, spawner } = setup();
    const launched = await launchReplay(deps, 'demo', OPTIONS);
    const child = spawner.children[0];
    child.stdout('::step 0 3\n');
    rmSync(path.join(root, 'demo'), { recursive: true });
    child.exit(0);
    const progress = await launched.live.finished;
    expect(progress.status).toBe('succeeded');
    expect(progress.warnings).toStrictEqual([
      'The run log could not be saved (ENOENT).',
    ]);
    expect(existsSync(path.join(root, 'demo'))).toBe(false);
  });

  it('adds the save warning when the run log service itself rejects', async () => {
    const { deps, spawner } = setup();
    const failing = {
      reserveRun: deps.replay.runLog?.reserveRun.bind(deps.replay.runLog),
      discardRun: () => Promise.resolve(),
      recordRun: () => Promise.reject(new Error('boom')),
    };
    const launched = await launchReplay(
      {
        ...deps,
        replay: { ...deps.replay, runLog: failing as never },
      },
      'demo',
      OPTIONS,
    );
    spawner.children[0].exit(0);
    const progress = await launched.live.finished;
    expect(progress.warnings).toStrictEqual([
      'The run log could not be saved.',
    ]);
  });

  it('launches without a folder when the recording folder is gone and says so', async () => {
    const { deps, spawner } = setup();
    rmSync(path.join(root, 'demo'), { recursive: true });
    const launched = await launchReplay(deps, 'demo', OPTIONS);
    expect(launched.runDirectory).toBeNull();
    expect(launched.warnings).toContain(
      'This run will not be logged: its folder could not be created.',
    );
    expect(spawner.children[0].request.env['BROWSER_RECORDER_RUN_DIR']).toBe(
      '',
    );
    expect(existsSync(path.join(root, 'demo'))).toBe(false);
  });

  it('runs as before and reports no folder when no run log is wired', async () => {
    const { deps, spawner } = setup({ isRunLogOff: true });
    const launched = await launchReplay(deps, 'demo', OPTIONS);
    expect(launched.runDirectory).toBeNull();
    expect(launched.warnings).toStrictEqual([]);
    expect(spawner.children[0].request.env['BROWSER_RECORDER_RUN_DIR']).toBe(
      '',
    );
    expect(runFolders()).toStrictEqual([]);
  });
});
