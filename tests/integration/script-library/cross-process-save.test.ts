import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { beforeEach, describe, expect, it } from 'vitest';

import { parseRecording } from '../../../src/script-library/domain/parse-recording.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const WORKER = path.resolve(
  import.meta.dirname,
  '../../support/cross-process-save-worker.ts',
);
const FOLDER = 'golden';
const POLL_MS = 20;
const STALE_AGE_MS = 60_000;

interface Outcome {
  readonly isOk: boolean;
  readonly message: string;
}

describe('saving one recording from two processes', () => {
  let root: string;
  let startSignal: string;
  let file: string;

  beforeEach(() => {
    const scratch = createScratchDir('cross-save-');
    root = path.join(scratch, 'recordings');
    mkdirSync(path.join(root, FOLDER), { recursive: true });
    file = path.join(root, FOLDER, 'recording.json');
    writeFileSync(file, JSON.stringify(BASIC_RECORDING, null, 2));
    startSignal = path.join(scratch, 'go');
  });

  function startWorker(dropped: number): Promise<Outcome> {
    const child = spawn(
      process.execPath,
      [
        '--experimental-strip-types',
        '--no-warnings',
        WORKER,
        root,
        FOLDER,
        startSignal,
        String(dropped),
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString();
    });
    return new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) resolve(JSON.parse(out) as Outcome);
        else reject(new Error(`worker exited with ${String(code)}`));
      });
    });
  }

  async function untilReady(...dropped: number[]): Promise<void> {
    while (
      !dropped.every((n) => existsSync(`${startSignal}.${String(n)}.ready`))
    )
      await sleep(POLL_MS);
  }

  it('lands one save, refuses the other and leaves one whole file', async () => {
    const first = startWorker(1);
    const second = startWorker(2);
    await untilReady(1, 2);
    writeFileSync(startSignal, '');

    const outcomes = await Promise.all([first, second]);

    expect(outcomes.filter((outcome) => outcome.isOk)).toHaveLength(1);
    expect(outcomes.find((outcome) => !outcome.isOk)?.message).toMatch(
      /changed on disk/u,
    );
    const saved = parseRecording(JSON.parse(readFileSync(file, 'utf8')));
    const kept = BASIC_RECORDING.events.length;
    expect([kept - 1, kept - 2]).toContain(saved.events.length);
    expect(existsSync(`${file}.lock`)).toBe(false);
  });

  it('takes over a lock a dead process left behind', async () => {
    writeFileSync(`${file}.lock`, 'dead-process');
    const longAgo = new Date(Date.now() - STALE_AGE_MS);
    utimesSync(`${file}.lock`, longAgo, longAgo);
    writeFileSync(startSignal, '');

    const outcome = await startWorker(1);

    expect(outcome.isOk).toBe(true);
    expect(existsSync(`${file}.lock`)).toBe(false);
  });
});
