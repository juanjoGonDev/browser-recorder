import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

import { withFileLock } from '../../../src/shared/adapters/file-lock.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const QUICK = { retryMs: 5, staleMs: 1000, timeoutMs: 200 };
const LONG_AGO_MS = 60_000;

describe('src/shared/adapters/file-lock.ts', () => {
  let lock: string;

  beforeEach(() => {
    lock = path.join(createScratchDir('file-lock-'), 'target.json.lock');
  });

  function ageLock(): void {
    const longAgo = new Date(Date.now() - LONG_AGO_MS);
    utimesSync(lock, longAgo, longAgo);
  }

  it('holds the lock file while the work runs and removes it after', async () => {
    const wasHeld = await withFileLock(lock, undefined, () =>
      Promise.resolve(existsSync(lock)),
    );

    expect(wasHeld).toBe(true);
    expect(existsSync(lock)).toBe(false);
  });

  it('removes the lock when the work rejects', async () => {
    await expect(
      withFileLock(lock, undefined, () => Promise.reject(new Error('boom'))),
    ).rejects.toThrow('boom');

    expect(existsSync(lock)).toBe(false);
  });

  it('runs two holders of one lock one after the other', async () => {
    const order: string[] = [];
    const hold = (name: string) =>
      withFileLock(lock, QUICK, async () => {
        order.push(`${name} in`);
        await new Promise((resolve) => setTimeout(resolve, 30));
        order.push(`${name} out`);
      });

    await Promise.all([hold('a'), hold('b')]);

    const first = order[0]?.split(' ')[0];
    expect(order.slice(0, 2)).toStrictEqual([`${first} in`, `${first} out`]);
    expect(order).toHaveLength(4);
  });

  it('takes over a lock its holder left behind', async () => {
    writeFileSync(lock, '');
    ageLock();

    await expect(
      withFileLock(lock, QUICK, () => Promise.resolve('wrote')),
    ).resolves.toBe('wrote');
  });

  it('gives up with a clear error while another process keeps the lock', async () => {
    writeFileSync(lock, 'someone-else');

    await expect(
      withFileLock(lock, QUICK, () => Promise.resolve('wrote')),
    ).rejects.toThrow(/locked by another browser-recorder process/u);
    expect(readFileSync(lock, 'utf8')).toBe('someone-else');
  });

  it.skipIf(process.platform === 'win32')(
    'gives up instead of spinning on a stale lock it cannot remove',
    async () => {
      writeFileSync(lock, 'dead');
      ageLock();
      const folder = path.dirname(lock);
      chmodSync(folder, 0o500);

      try {
        await expect(
          withFileLock(lock, QUICK, () => Promise.resolve(1)),
        ).rejects.toThrow(/locked/u);
      } finally {
        chmodSync(folder, 0o700);
      }
    },
  );

  it('releases only a lock it still owns', async () => {
    await withFileLock(lock, undefined, () => {
      // Another process took the lock over while this one held it.
      writeFileSync(lock, 'someone-else');
      return Promise.resolve();
    });

    expect(readFileSync(lock, 'utf8')).toBe('someone-else');
  });

  it('rejects while the folder of the lock is missing', async () => {
    const missing = path.join(path.dirname(lock), 'nope', 'x.lock');

    await expect(
      withFileLock(missing, QUICK, () => Promise.resolve(1)),
    ).rejects.toThrow();
    mkdirSync(path.dirname(missing), { recursive: true });
    await expect(
      withFileLock(missing, QUICK, () => Promise.resolve(2)),
    ).resolves.toBe(2);
  });
});
