import { describe, expect, it } from 'vitest';
import { createMacosKeychainKeyStore } from '../../../src/certificate-vault/adapters/macos-keychain-key-store.ts';
import type { VaultFailure } from '../../../src/certificate-vault/domain/vault-errors.ts';
import {
  createFakeCommandRunner,
  exited,
  type RunnerAnswer,
} from '../../support/fake-command-runner.ts';

const KEY = new Uint8Array(32).map((_value, index) => index + 1);
const KEY_B64 = Buffer.from(KEY).toString('base64');
const environment = { PATH: '/usr/bin', HOME: '/Users/me' };

const storeOver = (answers: readonly RunnerAnswer[]) => {
  const runner = createFakeCommandRunner(answers);
  return {
    runner,
    store: createMacosKeychainKeyStore({ runner, environment }),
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

describe('src/certificate-vault/adapters/macos-keychain-key-store.ts', () => {
  it('saves through security -i with the key only on stdin, then reads it back', async () => {
    const { runner, store } = storeOver([exited(''), exited(`${KEY_B64}\n`)]);

    await store.save(KEY);

    const add = runner.requests.at(0);
    const verify = runner.requests.at(1);
    expect(add?.command).toBe('/usr/bin/security');
    expect(add?.args).toEqual(['-i']);
    expect(add?.stdin).toBe(
      `add-generic-password -U -a certificate-vault -s browser-recorder -w ${KEY_B64}\n`,
    );
    expect(verify?.args).toEqual([
      'find-generic-password',
      '-a',
      'certificate-vault',
      '-s',
      'browser-recorder',
      '-w',
    ]);
  });

  it('never puts the key in a command, an argument or the environment', async () => {
    const { runner, store } = storeOver([exited(''), exited(KEY_B64)]);

    await store.save(KEY);
    await store.load().catch(() => undefined);

    for (const request of runner.requests) {
      const visible = JSON.stringify([
        request.command,
        request.args,
        request.env,
      ]);
      expect(visible).not.toContain(KEY_B64);
    }
  });

  it('gives the helper the parent environment', async () => {
    const { runner, store } = storeOver([exited(KEY_B64)]);

    await store.load();

    expect(runner.requests.at(0)?.env).toEqual(environment);
  });

  it('refuses a key that is not 44 base64 characters without running anything', async () => {
    const { runner, store } = storeOver([]);

    expect(await failureOf(store.save(new Uint8Array(16)))).toEqual({
      kind: 'keystore-unavailable',
      reason: 'failed',
    });
    expect(await failureOf(store.save(new Uint8Array(64)))).toEqual({
      kind: 'keystore-unavailable',
      reason: 'failed',
    });
    expect(runner.requests).toEqual([]);
  });

  it('reports a read-back that differs as verify-mismatch', async () => {
    const other = Buffer.alloc(32, 9).toString('base64');
    const { store } = storeOver([exited(''), exited(other)]);

    expect(await failureOf(store.save(KEY))).toEqual({
      kind: 'keystore-unavailable',
      reason: 'verify-mismatch',
    });
  });

  it('reads the key as bytes, and exit 44 means no key', async () => {
    const { store } = storeOver([exited(`${KEY_B64}\n`)]);
    expect(await store.load()).toEqual(KEY);

    const { store: empty } = storeOver([exited('', 44, 'could not be found')]);
    expect(await empty.load()).toBeNull();
  });

  it.each([
    [exited('', 36, 'User interaction is not allowed.'), 'locked'],
    [exited('', 128, 'User canceled the operation.'), 'denied'],
    [exited('', 1, 'something odd'), 'failed'],
    [exited('not base64 at all', 0), 'failed'],
    [{ kind: 'missing' } as const, 'tool-missing'],
    [{ kind: 'timed-out' } as const, 'timed-out'],
  ] as const)('maps %j to %s on load', async (answer, reason) => {
    const { store } = storeOver([answer]);

    expect(await failureOf(store.load())).toEqual({
      kind: 'keystore-unavailable',
      reason,
    });
  });

  it('maps an add failure to its reason before verifying', async () => {
    const { runner, store } = storeOver([
      exited('', 0, 'security: User interaction is not allowed.'),
    ]);

    expect(await failureOf(store.save(KEY))).toEqual({
      kind: 'keystore-unavailable',
      reason: 'locked',
    });
    expect(runner.requests).toHaveLength(1);
  });

  it('trusts the read-back, not an unknown warning, when the add exits 0', async () => {
    const { store } = storeOver([
      exited('', 0, 'security: warning, nothing serious'),
      exited(KEY_B64),
    ]);

    await expect(store.save(KEY)).resolves.toBeUndefined();
  });

  it('reports a non-zero add exit with unknown text as failed', async () => {
    const { store } = storeOver([exited('', 1, 'odd')]);

    expect(await failureOf(store.save(KEY))).toEqual({
      kind: 'keystore-unavailable',
      reason: 'failed',
    });
  });

  it('reports a missing security tool on save', async () => {
    const { store } = storeOver([{ kind: 'missing' }]);

    expect(await failureOf(store.save(KEY))).toEqual({
      kind: 'keystore-unavailable',
      reason: 'tool-missing',
    });
  });
});
