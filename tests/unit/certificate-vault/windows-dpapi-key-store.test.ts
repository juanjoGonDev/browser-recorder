import { describe, expect, it } from 'vitest';
import {
  DPAPI_ENTROPY,
  PROTECT_SCRIPT,
  UNPROTECT_SCRIPT,
  encodePowerShell,
} from '../../../src/certificate-vault/adapters/dpapi-scripts.ts';
import { createWindowsDpapiKeyStore } from '../../../src/certificate-vault/adapters/windows-dpapi-key-store.ts';
import type { VaultFailure } from '../../../src/certificate-vault/domain/vault-errors.ts';
import {
  createFakeCommandRunner,
  exited,
  type RunnerAnswer,
} from '../../support/fake-command-runner.ts';
import { createMemoryVaultFile } from '../../support/memory-certificate-vault.ts';

const KEY = new Uint8Array(32).map((_value, index) => index + 1);
const KEY_B64 = Buffer.from(KEY).toString('base64');
const BLOB = 'QkxPQi1PRi1EUEFQSS1CWVRFUw==';
const POWERSHELL =
  'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const environment: Record<string, string> = Object.fromEntries([
  ['SystemRoot', 'C:\\Windows'],
  ['PATH', 'C:\\x'],
]);

const storeOver = (
  answers: readonly RunnerAnswer[],
  blobText: string | null = null,
) => {
  const runner = createFakeCommandRunner(answers);
  const blob = createMemoryVaultFile(blobText);
  return {
    runner,
    blob,
    store: createWindowsDpapiKeyStore({ runner, environment, blob }),
  };
};

const failureOf = async (action: Promise<unknown>): Promise<unknown> => {
  try {
    await action;
  } catch (error) {
    return (error as VaultFailure).failure;
  }
  return undefined;
};

describe('src/certificate-vault/adapters/windows-dpapi-key-store.ts', () => {
  it('wraps the key with a static DPAPI script on stdin and stores only the blob', async () => {
    const { runner, blob, store } = storeOver([exited(BLOB), exited(KEY_B64)]);

    await store.save(KEY);

    const protect = runner.requests.at(0);
    expect(protect?.command).toBe(POWERSHELL);
    expect(protect?.args).toEqual([
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      encodePowerShell(PROTECT_SCRIPT),
    ]);
    expect(protect?.stdin).toBe(KEY_B64);
    expect(blob.text()).toBe(BLOB);
    expect(blob.text()).not.toContain(KEY_B64);
  });

  it('keeps the key out of every command, argument and environment', async () => {
    const { runner, store } = storeOver([exited(BLOB), exited(KEY_B64)]);

    await store.save(KEY);

    for (const request of runner.requests) {
      const visible = JSON.stringify([
        request.command,
        request.args,
        request.env,
      ]);
      expect(visible).not.toContain(KEY_B64);
    }
  });

  it('uses DPAPI for the current user with a fixed entropy in both scripts', () => {
    for (const script of [PROTECT_SCRIPT, UNPROTECT_SCRIPT]) {
      expect(script).toContain('CurrentUser');
      expect(script).toContain(DPAPI_ENTROPY);
      expect(script).toContain('ProtectedData');
    }
    expect(PROTECT_SCRIPT).toContain('::Protect(');
    expect(UNPROTECT_SCRIPT).toContain('::Unprotect(');
  });

  it('decodes the encoded command as UTF-16LE base64', () => {
    expect(
      Buffer.from(encodePowerShell('Write-Output 1'), 'base64').toString(
        'utf16le',
      ),
    ).toBe('Write-Output 1');
  });

  it('loads by unprotecting the blob, with the blob on stdin', async () => {
    const { runner, store } = storeOver([exited(KEY_B64)], BLOB);

    expect(await store.load()).toEqual(KEY);
    expect(runner.requests.at(0)?.stdin).toBe(BLOB);
    expect(runner.requests.at(0)?.args.at(-1)).toBe(
      encodePowerShell(UNPROTECT_SCRIPT),
    );
  });

  it('answers no key without running PowerShell when there is no blob file', async () => {
    const { runner, store } = storeOver([]);

    expect(await store.load()).toBeNull();
    expect(runner.requests).toEqual([]);
  });

  it('falls back to C:\\Windows when SystemRoot is unset', async () => {
    const runner = createFakeCommandRunner([exited(KEY_B64)]);
    const store = createWindowsDpapiKeyStore({
      runner,
      environment: {},
      blob: createMemoryVaultFile(BLOB),
    });

    await store.load();

    expect(runner.requests.at(0)?.command).toBe(POWERSHELL);
  });

  it('reports a read-back that differs as verify-mismatch', async () => {
    const other = Buffer.alloc(32, 7).toString('base64');
    const { store } = storeOver([exited(BLOB), exited(other)]);

    expect(await failureOf(store.save(KEY))).toEqual({
      kind: 'keystore-unavailable',
      reason: 'verify-mismatch',
    });
  });

  it('writes no blob when protecting fails', async () => {
    const { blob, store } = storeOver([exited('', 1, 'Constrained language')]);

    expect(await failureOf(store.save(KEY))).toEqual({
      kind: 'keystore-unavailable',
      reason: 'failed',
    });
    expect(blob.writeCalls()).toBe(0);
  });

  it.each([
    [{ kind: 'missing' } as const, 'tool-missing'],
    [{ kind: 'timed-out' } as const, 'timed-out'],
    [exited('', 1, 'The data is invalid'), 'failed'],
    [exited('not a key', 0), 'failed'],
    [exited('', 0), 'failed'],
  ] as const)('maps %j to %s on load', async (answer, reason) => {
    const { store } = storeOver([answer], BLOB);

    expect(await failureOf(store.load())).toEqual({
      kind: 'keystore-unavailable',
      reason,
    });
  });

  it('refuses a key that is not 32 bytes without running PowerShell', async () => {
    const { runner, store } = storeOver([]);

    expect(await failureOf(store.save(new Uint8Array(8)))).toMatchObject({
      reason: 'failed',
    });
    expect(runner.requests).toEqual([]);
  });
});
