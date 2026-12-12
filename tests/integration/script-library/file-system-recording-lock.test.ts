import { mkdtemp, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createFileSystemRecordingRepository } from '../../../src/script-library/adapters/file-system-recording-repository.ts';
import type { RecordingRepository } from '../../../src/script-library/application/ports/recording-repository.ts';

const QUICK = { retryMs: 5, staleMs: 1000, timeoutMs: 200 };
const LONG_AGO_MS = 60_000;
let root = '';
let repository: RecordingRepository;

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

describe('FileSystemRecordingRepository withLock', () => {
  beforeEach(async () => {
    root = join(await mkdtemp(join(tmpdir(), 'repo-lock-')), 'recordings');
    repository = createFileSystemRecordingRepository({
      root,
      lockTiming: QUICK,
    });
    await repository.reserve('a');
  });

  afterEach(async () => {
    await rm(join(root, '..'), { recursive: true, force: true });
  });

  const lockOf = (slug: string) => join(root, slug, 'recording.json.lock');

  it('holds recording.json.lock inside the recording folder while it works', async () => {
    const wasHeld = await repository.withLock('a', async () =>
      exists(lockOf('a')),
    );

    expect(wasHeld).toBe(true);
    expect(await exists(lockOf('a'))).toBe(false);
  });

  it('refuses with a clear error while another process holds the lock', async () => {
    await writeFile(lockOf('a'), 'someone-else');

    await expect(
      repository.withLock('a', () => Promise.resolve(1)),
    ).rejects.toThrow(/locked by another browser-recorder process/u);
  });

  it('takes over the lock of a process that died', async () => {
    await writeFile(lockOf('a'), 'dead');
    const longAgo = new Date(Date.now() - LONG_AGO_MS);
    await utimes(lockOf('a'), longAgo, longAgo);

    await expect(
      repository.withLock('a', () => Promise.resolve('wrote')),
    ).resolves.toBe('wrote');
  });

  it('leaves no lock behind in the folder a recording was moved to', async () => {
    await repository.withLock('a', () => repository.move('a', 'b'));

    expect(await exists(lockOf('b'))).toBe(false);
    expect(await repository.withLock('b', () => Promise.resolve(1))).toBe(1);
  });

  it('refuses a slug that is not one safe path segment', async () => {
    await expect(
      repository.withLock('../x', () => Promise.resolve(1)),
    ).rejects.toThrow(/Invalid recording slug/u);
  });
});
