import { setTimeout as delay } from 'node:timers/promises';

const POLL_MS = 20;
const EXIT_WAIT_MS = 5000;
const SIGNAL_CHECK = 0;

/** Whether a process with this id still exists. */
export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, SIGNAL_CHECK);
    return true;
  } catch {
    return false;
  }
}

function forceKill(pid: number): void {
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    // Already gone: nothing to stop.
  }
}

/**
 * Kills a process and waits until it is gone. A kill only starts the end:
 * Windows terminates a process asynchronously and keeps its current folder
 * open until it has, so removing that folder right away fails with EBUSY.
 */
export async function stopProcess(pid: number): Promise<void> {
  forceKill(pid);
  const deadline = Date.now() + EXIT_WAIT_MS;
  while (isProcessAlive(pid) && Date.now() < deadline) {
    await delay(POLL_MS);
  }
}
