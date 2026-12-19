import { describe, expect, it } from 'vitest';
import { createLinuxSecretToolKeyStore } from '../../../src/certificate-vault/adapters/linux-secret-tool-key-store.ts';
import type { VaultFailure } from '../../../src/certificate-vault/domain/vault-errors.ts';
import {
  createFakeCommandRunner,
  exited,
  type RunnerAnswer,
} from '../../support/fake-command-runner.ts';

const KEY = new Uint8Array(32).map((_value, index) => index + 1);
const KEY_B64 = Buffer.from(KEY).toString('base64');
const environment = {
  PATH: '/usr/bin',
  DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/x',
};

const storeOver = (answers: readonly RunnerAnswer[]) => {
  const runner = createFakeCommandRunner(answers);
  return {
    runner,
    store: createLinuxSecretToolKeyStore({ runner, environment }),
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

describe('src/certificate-vault/adapters/linux-secret-tool-key-store.ts', () => {
  it('stores with secret-tool store, the key on stdin, then reads it back', async () => {
    const { runner, store } = storeOver([exited(''), exited(KEY_B64)]);

    await store.save(KEY);

    const add = runner.requests.at(0);
    const lookup = runner.requests.at(1);
    expect(add?.command).toBe('secret-tool');
    expect(add?.args).toEqual([
      'store',
      '--label=browser-recorder certificate vault',
      'service',
      'browser-recorder',
      'account',
      'certificate-vault',
    ]);
    expect(add?.stdin).toBe(KEY_B64);
    expect(lookup?.args).toEqual([
      'lookup',
      'service',
      'browser-recorder',
      'account',
      'certificate-vault',
    ]);
  });

  it('keeps the key out of every command, argument and environment', async () => {
    const { runner, store } = storeOver([exited(''), exited(KEY_B64)]);

    await store.save(KEY);

    for (const request of runner.requests) {
      const visible = JSON.stringify([
        request.command,
        request.args,
        request.env,
      ]);
      expect(visible).not.toContain(KEY_B64);
    }
    expect(runner.requests.at(0)?.env).toEqual(environment);
  });

  it('reads the key, and exit 1 with nothing printed means no key', async () => {
    expect(await storeOver([exited(KEY_B64)]).store.load()).toEqual(KEY);
    expect(await storeOver([exited('', 1, '')]).store.load()).toBeNull();
  });

  it.each([
    [exited('', 1, 'Cannot autolaunch D-Bus without X11'), 'failed'],
    [exited('', 1, 'Object is locked'), 'locked'],
    [exited('', 1, 'Access denied'), 'denied'],
    [exited('garbage', 0), 'failed'],
    [{ kind: 'missing' } as const, 'tool-missing'],
    [{ kind: 'timed-out' } as const, 'timed-out'],
  ] as const)('maps %j to %s on load', async (answer, reason) => {
    expect(await failureOf(storeOver([answer]).store.load())).toEqual({
      kind: 'keystore-unavailable',
      reason,
    });
  });

  it('reports a read-back that differs or is empty as verify-mismatch', async () => {
    const other = Buffer.alloc(32, 5).toString('base64');

    for (const answer of [exited(other), exited('', 1, '')]) {
      expect(
        await failureOf(storeOver([exited(''), answer]).store.save(KEY)),
      ).toEqual({
        kind: 'keystore-unavailable',
        reason: 'verify-mismatch',
      });
    }
  });

  it('maps a failed store to its reason without verifying', async () => {
    const { runner, store } = storeOver([exited('', 1, 'Object is locked')]);

    expect(await failureOf(store.save(KEY))).toEqual({
      kind: 'keystore-unavailable',
      reason: 'locked',
    });
    expect(runner.requests).toHaveLength(1);
  });

  it('reports a missing secret-tool on save', async () => {
    expect(
      await failureOf(storeOver([{ kind: 'missing' }]).store.save(KEY)),
    ).toEqual({ kind: 'keystore-unavailable', reason: 'tool-missing' });
  });

  it('refuses a key that is not 32 bytes without running anything', async () => {
    const { runner, store } = storeOver([]);

    expect(await failureOf(store.save(new Uint8Array(3)))).toMatchObject({
      reason: 'failed',
    });
    expect(runner.requests).toEqual([]);
  });
});
