import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const CHILD = path.resolve('tests/support/long-paste-signal-child.ts');
const PASTED_LINES = 24_000;
const WAIT_MS = 60_000;
/** Well inside the 8 s save deadline the real signal path races against. */
const SAVE_BOUND_MS = 4_000;
/** What the child prints once its SIGTERM handler is installed. */
const READY_LINE = 'ready\n';

interface Outcome {
  readonly code: number;
  readonly files: readonly string[];
  readonly hasLog: boolean;
  /** From the SIGTERM to the end of the child. */
  readonly ms: number;
}

/** Sends a real SIGTERM once the child is ready and reads how it left. */
function saveOnSignal(runsRoot: string): Promise<Outcome> {
  const child = spawn(
    process.execPath,
    ['--experimental-strip-types', CHILD, runsRoot, String(PASTED_LINES)],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  let output = '';
  let signalledAt = Number.NaN;
  child.stdout.on('data', (chunk: Buffer) => {
    output += chunk.toString();
    if (Number.isNaN(signalledAt) && output.startsWith(READY_LINE)) {
      signalledAt = performance.now();
      child.kill('SIGTERM');
    }
  });
  return new Promise((resolve) => {
    child.once('close', () => {
      const ms = performance.now() - signalledAt;
      const report = JSON.parse(output.slice(READY_LINE.length)) as object;
      resolve({ ...(report as Omit<Outcome, 'ms'>), ms });
    });
  });
}

describe('src/replay-run-log/application/run-log-service.ts on a signal with a long paste', () => {
  let root = '';

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'long-paste-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it.skipIf(process.platform === 'win32')(
    'writes run.json before the save deadline after a real SIGTERM',
    async () => {
      const outcome = await saveOnSignal(root);
      expect(outcome.code).toBe(143);
      expect(outcome.hasLog).toBe(true);
      expect(outcome.files).toStrictEqual(['run.json']);
      expect(outcome.ms).toBeLessThan(SAVE_BOUND_MS);
    },
    WAIT_MS,
  );
});
