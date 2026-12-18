import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';

import {
  createRelaunchNotice,
  relaunchTui,
  type RelaunchChild,
  type RelaunchDeps,
} from '../../../src/composition/relaunch-tui.ts';

class FakeChild extends EventEmitter implements RelaunchChild {
  readonly killed: string[] = [];
  kill(signal: NodeJS.Signals): boolean {
    this.killed.push(signal);
    return true;
  }
}

function setup(options: {
  env?: Record<string, string>;
  execArgv?: string[];
  openssl?: string;
  platform?: NodeJS.Platform;
  spawn?: RelaunchDeps['spawn'];
}) {
  const child = new FakeChild();
  const processEvents = new EventEmitter();
  const spawn = vi.fn(options.spawn ?? (() => child));
  const deps: RelaunchDeps = {
    spawn,
    process: {
      execPath: '/usr/bin/node',
      execArgv: options.execArgv ?? [],
      versions: { openssl: options.openssl ?? '3.0.13' },
      argv: ['/usr/bin/node', '/app/main.js'],
      env: options.env ?? { DEBUG: 'pw:channel' },
      platform: options.platform ?? 'linux',
      on: (event, listener) => processEvents.on(event, listener),
      off: (event, listener) => processEvents.off(event, listener),
    },
  };
  return { child, processEvents, spawn, deps };
}

describe('relaunchTui', () => {
  it('skips without spawning when OpenSSL is older than 3', async () => {
    const { spawn, deps } = setup({ openssl: '1.1.1w' });
    await expect(relaunchTui(deps)).resolves.toStrictEqual({ kind: 'skipped' });
    expect(spawn).not.toHaveBeenCalled();
  });

  it('spawns exactly one child with inherited stdio, the flag and the guard', async () => {
    const { child, spawn, deps } = setup({});
    const outcome = relaunchTui(deps);
    child.emit('exit', 0, null);
    await outcome;
    expect(spawn).toHaveBeenCalledTimes(1);
    const [command, args, options] = spawn.mock.calls[0] ?? [];
    expect(command).toBe('/usr/bin/node');
    expect(args).toEqual(['--openssl-legacy-provider', '/app/main.js']);
    expect(options?.stdio).toBe('inherit');
    expect(options?.env).toEqual({
      BROWSER_RECORDER_LEGACY_PROVIDER: '1',
    });
  });

  it('propagates the exit code 3', async () => {
    const { child, deps } = setup({});
    const outcome = relaunchTui(deps);
    child.emit('exit', 3, null);
    expect(await outcome).toEqual({ kind: 'exited', exitCode: 3 });
  });

  it('maps a child killed by SIGTERM to 143', async () => {
    const { child, deps } = setup({});
    const outcome = relaunchTui(deps);
    child.emit('exit', null, 'SIGTERM');
    expect(await outcome).toEqual({ kind: 'exited', exitCode: 143 });
  });

  it('ignores SIGINT and forwards SIGTERM and SIGHUP', async () => {
    const { child, processEvents, deps } = setup({});
    const outcome = relaunchTui(deps);
    processEvents.emit('SIGINT');
    processEvents.emit('SIGTERM');
    processEvents.emit('SIGHUP');
    expect(child.killed).toEqual(['SIGTERM', 'SIGHUP']);
    expect(processEvents.listenerCount('SIGINT')).toBe(1);
    child.emit('exit', 0, null);
    await outcome;
  });

  it('also ignores SIGBREAK on Windows and none on POSIX', async () => {
    const win = setup({ platform: 'win32' });
    const outcome = relaunchTui(win.deps);
    expect(win.processEvents.listenerCount('SIGBREAK')).toBe(1);
    win.child.emit('exit', 0, null);
    await outcome;
    const posix = setup({});
    const posixOutcome = relaunchTui(posix.deps);
    expect(posix.processEvents.listenerCount('SIGBREAK')).toBe(0);
    posix.child.emit('exit', 0, null);
    await posixOutcome;
  });

  it('removes every signal listener once the child is gone', async () => {
    const { child, processEvents, deps } = setup({});
    const outcome = relaunchTui(deps);
    child.emit('exit', 0, null);
    await outcome;
    expect(processEvents.eventNames()).toEqual([]);
  });

  it('runs in-process when the spawn event reports an error', async () => {
    const { child, deps } = setup({});
    const outcome = relaunchTui(deps);
    child.emit('error', new Error('ENOENT'));
    expect(await outcome).toEqual({ kind: 'spawn-failed' });
  });

  it('never runs a second TUI when the child errors after it started', async () => {
    const { child, deps } = setup({});
    const outcome = relaunchTui(deps);
    child.emit('spawn');
    child.emit('error', new Error('kill failed'));
    child.emit('exit', 7, null);
    expect(await outcome).toEqual({ kind: 'exited', exitCode: 7 });
  });

  it('runs in-process when spawn throws', async () => {
    const { deps } = setup({
      spawn: () => {
        throw new Error('EACCES');
      },
    });
    expect(await relaunchTui(deps)).toEqual({ kind: 'spawn-failed' });
  });

  it('does not spawn when the flag is already active', async () => {
    const { spawn, deps } = setup({ execArgv: ['--openssl-legacy-provider'] });
    expect(await relaunchTui(deps)).toEqual({ kind: 'skipped' });
    expect(spawn).not.toHaveBeenCalled();
  });

  it('does not spawn when the guard is set', async () => {
    const { spawn, deps } = setup({
      env: { BROWSER_RECORDER_LEGACY_PROVIDER: '1' },
    });
    expect(await relaunchTui(deps)).toEqual({ kind: 'skipped' });
    expect(spawn).not.toHaveBeenCalled();
  });
});

describe('createRelaunchNotice', () => {
  it('stays silent until a spawn failure is remembered', () => {
    const notice = createRelaunchNotice();
    expect(notice.noticeFor('legacy-provider-unavailable')).toBeNull();
  });

  it('shows one line only for legacy-provider-unavailable after a failure', () => {
    const notice = createRelaunchNotice();
    notice.rememberSpawnFailure();
    const text = notice.noticeFor('legacy-provider-unavailable');
    expect(text).toMatch(/restart|relaunch/iu);
    expect(text).not.toContain('\n');
    expect(notice.noticeFor('certificate-expired')).toBeNull();
  });
});
