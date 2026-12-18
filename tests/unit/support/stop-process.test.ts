import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';

import { isProcessAlive, stopProcess } from '../../support/stop-process.ts';

const LIFETIME_MS = 60_000;

function startSleeper(): number {
  const child = spawn(process.execPath, [
    '-e',
    `setTimeout(() => undefined, ${LIFETIME_MS})`,
  ]);
  if (child.pid === undefined) throw new Error('the sleeper did not start');
  return child.pid;
}

describe('tests/support/stop-process.ts', () => {
  it('reports a running process as alive', () => {
    const pid = startSleeper();
    try {
      expect(isProcessAlive(pid)).toBe(true);
    } finally {
      process.kill(pid, 'SIGKILL');
    }
  });

  // A killed child stays in the process table until its parent reaps it, the
  // way Windows keeps a terminating process, and its folders, for a moment.
  it('returns only once the killed process is gone', async () => {
    const pid = startSleeper();
    await stopProcess(pid);
    expect(isProcessAlive(pid)).toBe(false);
  });

  it('accepts a process that has already ended', async () => {
    const pid = startSleeper();
    await stopProcess(pid);
    await expect(stopProcess(pid)).resolves.toBeUndefined();
  });
});
