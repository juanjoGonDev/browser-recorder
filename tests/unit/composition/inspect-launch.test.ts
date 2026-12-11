import { describe, expect, it, vi } from 'vitest';

import {
  launchInspection,
  type InspectLaunch,
  type ScriptFiles,
} from '../../../src/composition/inspect-launch.ts';
import type { ReplayLaunchDeps } from '../../../src/composition/launch-replay.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import { BRAVE_CHOICE, BRAVE_TARGET } from '../../support/browser-fixtures.ts';
import { createFakeSpawner } from '../../support/composition-fakes.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import type { RunLogService } from '../../../src/replay-run-log/application/run-log-service.ts';

const RECORDING = recordingOf(
  [{ kind: 'goto', offsetMs: 0, pageId: 'page1', url: 'https://x.test/' }],
  { slug: 'demo', browser: BRAVE_CHOICE },
);
const RUN: InspectLaunch = {
  slug: 'demo',
  recording: RECORDING,
  script: '// the inspection script',
  options: { timing: RECORDED_TIMING, isHeadless: true },
};

function setup(options: { isRunLogSet?: boolean; planFailure?: Error } = {}) {
  const spawner = createFakeSpawner();
  const release = vi.fn(() => Promise.resolve());
  const calls: string[] = [];
  const reserveRun = vi.fn(() => Promise.reject(new Error('no folder')));
  const deps: ReplayLaunchDeps = {
    library: {
      regenerateScript: () => Promise.reject(new Error('must not regenerate')),
    },
    planner: {
      forReplay: () =>
        options.planFailure
          ? Promise.reject(options.planFailure)
          : Promise.resolve({
              choice: BRAVE_CHOICE,
              target: BRAVE_TARGET,
              warnings: [],
              release,
            }),
    },
    installation: { isInstalled: () => Promise.resolve(true) },
    replay: {
      spawner,
      nodePath: '/usr/bin/node',
      cancelGraceMs: 3000,
      cwd: '/pkg',
      scriptPathOf: (slug) => `/library/${slug}/script.mjs`,
      parentEnv: {},
      ...(options.isRunLogSet === true
        ? { runLog: { reserveRun } as unknown as RunLogService }
        : {}),
    },
  };
  return { deps, spawner, calls, release, reserveRun };
}

describe('src/composition/inspect-launch.ts', () => {
  it('writes the script next to the recording script and runs that one headless', async () => {
    const { deps, spawner, calls } = setup();

    await launchInspection(deps, RUN, files(calls));

    const written = calls.find((call) => call.startsWith('write '));
    expect(written).toMatch(
      /^write [\\/]library[\\/]demo[\\/]inspect-[\w-]+\.mjs$/u,
    );
    expect(calls).toContain('text // the inspection script');
    expect(spawner.children[0]?.request.args).toStrictEqual([
      written?.slice('write '.length),
    ]);
    expect(spawner.children[0]?.request.env).toMatchObject({
      BROWSER_RECORDER_HEADLESS: '1',
    });
  });

  it('sweeps stale scripts of the folder before writing a new one', async () => {
    const { deps, calls } = setup();

    await launchInspection(deps, RUN, files(calls));

    expect(calls[0]).toBe('stale /library/demo');
    expect(calls[1]).toMatch(/^write /u);
  });

  it('removes the script once the replay ended and its profile was released', async () => {
    const { deps, spawner, calls } = setup();
    const launched = await launchInspection(deps, RUN, files(calls));
    expect(calls.some((call) => call.startsWith('remove '))).toBe(false);

    spawner.children[0]?.exit(0);
    await launched.released;

    const written = calls.find((call) => call.startsWith('write '));
    expect(calls).toContain(`remove ${written?.slice('write '.length)}`);
  });

  it('removes the script when the launch fails before the browser', async () => {
    const { deps, calls } = setup({ planFailure: new Error('no browser') });

    await expect(launchInspection(deps, RUN, files(calls))).rejects.toThrow(
      'no browser',
    );

    expect(calls.some((call) => call.startsWith('remove '))).toBe(true);
  });

  it('never reserves a run folder, so the last run stays as it was', async () => {
    const { deps, spawner, calls, reserveRun } = setup({ isRunLogSet: true });

    const launched = await launchInspection(deps, RUN, files(calls));
    spawner.children[0]?.exit(0);
    await launched.released;

    expect(reserveRun).not.toHaveBeenCalled();
    expect(launched.runDirectory).toBeNull();
  });

  it('uses a different script name every time', async () => {
    const { deps, calls } = setup();

    await launchInspection(deps, RUN, files(calls));
    await launchInspection(deps, RUN, files(calls));

    const names = calls.filter((call) => call.startsWith('write '));
    expect(new Set(names).size).toBe(2);
  });
});

function files(calls: string[]): ScriptFiles {
  return {
    write: (path, text) => {
      calls.push(`write ${path}`, `text ${text}`);
      return Promise.resolve();
    },
    remove: (path) => {
      calls.push(`remove ${path}`);
      return Promise.resolve();
    },
    removeStale: (directory) => {
      calls.push(`stale ${directory}`);
      return Promise.resolve();
    },
  };
}
