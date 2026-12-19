import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const CHILD = path.resolve('tests/support/hangup-cli-child.ts');
const SIGHUP_EXIT_CODE = 129;
const WAIT_MS = 30_000;

interface Exit {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
}

function runUntilHangUp(runsRoot: string): Promise<Exit> {
  const child = spawn(
    process.execPath,
    ['--experimental-strip-types', CHILD, runsRoot],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  child.stdout.once('data', () => {
    child.kill('SIGHUP');
  });
  return new Promise((resolve) => {
    child.once('close', (code, signal) => {
      resolve({ code, signal });
    });
  });
}

describe('src/cli/adapters/process-interrupt-signals.ts SIGHUP, in a child process', () => {
  let root = '';

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'hangup-cli-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  // Windows ends a process killed with SIGHUP; it only emulates the signal on console close.
  it.skipIf(process.platform === 'win32')(
    'writes the run log and exits with 129 when the terminal is closed',
    async () => {
      const exit = await runUntilHangUp(root);
      const runs = path.join(root, 'demo', 'runs');
      const [folder] = readdirSync(runs);
      const log = JSON.parse(
        readFileSync(path.join(runs, folder, 'run.json'), 'utf8'),
      ) as { outcome: string };
      expect(exit).toStrictEqual({ code: SIGHUP_EXIT_CODE, signal: null });
      expect(log.outcome).toBe('cancelled');
    },
    WAIT_MS,
  );
});
