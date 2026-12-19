import { describe, expect, it } from 'vitest';
import {
  writePrivateFile,
  type PrivateFs,
} from '../../../src/certificate-vault/adapters/write-private-file.ts';

interface Recorded {
  readonly calls: string[];
  readonly fs: PrivateFs;
}

const code = (name: string): Error =>
  Object.assign(new Error(name), { code: name });

function fakeFs(
  options: {
    renameFailures?: readonly Error[];
    writeFailure?: Error;
  } = {},
): Recorded {
  const calls: string[] = [];
  const failures = [...(options.renameFailures ?? [])];
  return {
    calls,
    fs: {
      mkdir: (path, mode) => {
        calls.push(`mkdir ${path} ${mode.toString(8)}`);
        return Promise.resolve();
      },
      chmod: (path, mode) => {
        calls.push(`chmod ${path} ${mode.toString(8)}`);
        return Promise.resolve();
      },
      openExclusive: (path, mode) => {
        calls.push(
          `open wx ${mode.toString(8)} ${path.replace(/\.\d+\.[0-9a-f]+\.tmp$/u, '.TMP')}`,
        );
        return Promise.resolve({
          writeFile: () =>
            options.writeFailure === undefined
              ? Promise.resolve()
              : Promise.reject(options.writeFailure),
          sync: () => {
            calls.push('sync');
            return Promise.resolve();
          },
          close: () => {
            calls.push('close');
            return Promise.resolve();
          },
        });
      },
      rename: (from, to) => {
        calls.push(
          `rename ${from.replace(/\.\d+\.[0-9a-f]+\.tmp$/u, '.TMP')} ${to}`,
        );
        const failure = failures.shift();
        return failure === undefined
          ? Promise.resolve()
          : Promise.reject(failure);
      },
      unlink: (path) => {
        calls.push(`unlink ${path.replace(/\.\d+\.[0-9a-f]+\.tmp$/u, '.TMP')}`);
        return Promise.resolve();
      },
    },
  };
}

const noSleep = (): Promise<void> => Promise.resolve();

describe('src/certificate-vault/adapters/write-private-file.ts', () => {
  it('makes a 0700 folder, writes an exclusive 0600 temp file, syncs, then renames', async () => {
    const { fs, calls } = fakeFs();

    await writePrivateFile('/data/certificates/vault.json', 'text', {
      fs,
      sleep: noSleep,
    });

    expect(calls).toEqual([
      'mkdir /data/certificates 700',
      'chmod /data/certificates 700',
      'open wx 600 /data/certificates/vault.json.TMP',
      'sync',
      'close',
      'rename /data/certificates/vault.json.TMP /data/certificates/vault.json',
    ]);
  });

  it('retries a rename that fails with EPERM or EBUSY', async () => {
    const { fs, calls } = fakeFs({
      renameFailures: [code('EPERM'), code('EBUSY')],
    });

    await writePrivateFile('/d/vault.json', 'x', { fs, sleep: noSleep });

    expect(calls.filter((call) => call.startsWith('rename'))).toHaveLength(3);
    expect(calls.some((call) => call.startsWith('unlink'))).toBe(false);
  });

  it('gives up after five locked renames, removing the temp file', async () => {
    const locked = Array.from({ length: 5 }, () => code('EPERM'));
    const { fs, calls } = fakeFs({ renameFailures: locked });

    await expect(
      writePrivateFile('/d/vault.json', 'x', { fs, sleep: noSleep }),
    ).rejects.toThrow('EPERM');
    expect(calls.at(-1)).toBe('unlink /d/vault.json.TMP');
  });

  it('does not retry other rename errors and removes the temp file', async () => {
    const { fs, calls } = fakeFs({ renameFailures: [code('ENOSPC')] });

    await expect(
      writePrivateFile('/d/vault.json', 'x', { fs, sleep: noSleep }),
    ).rejects.toThrow('ENOSPC');
    expect(calls.filter((call) => call.startsWith('rename'))).toHaveLength(1);
    expect(calls.at(-1)).toBe('unlink /d/vault.json.TMP');
  });

  it('removes the temp file and closes the handle when the write fails', async () => {
    const { fs, calls } = fakeFs({ writeFailure: code('EIO') });

    await expect(
      writePrivateFile('/d/vault.json', 'x', { fs, sleep: noSleep }),
    ).rejects.toThrow('EIO');
    expect(calls).toContain('close');
    expect(calls.at(-1)).toBe('unlink /d/vault.json.TMP');
    expect(calls.some((call) => call.startsWith('rename'))).toBe(false);
  });
});
