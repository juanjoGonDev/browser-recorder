import { describe, expect, it } from 'vitest';
import { createNodeVaultCrypto } from '../../../src/certificate-vault/adapters/node-vault-crypto.ts';
import { createVaultStore } from '../../../src/certificate-vault/application/vault-store.ts';
import { parseEnvelope } from '../../../src/certificate-vault/domain/vault-envelope.ts';
import { VaultFailure } from '../../../src/certificate-vault/domain/vault-errors.ts';
import type { VaultContents } from '../../../src/certificate-vault/domain/vault-contents.ts';
import { vaultEntry } from '../../support/certificate-vault-builders.ts';
import {
  createMemoryKeyStore,
  createMemoryVaultFile,
} from '../../support/memory-certificate-vault.ts';

const crypto = createNodeVaultCrypto();

const rig = () => {
  const keys = createMemoryKeyStore();
  const file = createMemoryVaultFile();
  const build = () => createVaultStore({ file, keys, crypto });
  return { keys, file, store: build(), build };
};

const append = (id: string) => (contents: VaultContents) => ({
  next: { entries: [...contents.entries, vaultEntry(id)] },
  result: id,
});

const failureKind = async (action: Promise<unknown>): Promise<unknown> => {
  try {
    await action;
  } catch (error) {
    return (error as VaultFailure).failure.kind;
  }
  return undefined;
};

describe('src/certificate-vault/application/vault-store.ts', () => {
  it('loads an empty vault without touching the keystore', async () => {
    const { store, keys } = rig();

    expect(await store.load()).toEqual({ entries: [] });
    expect([keys.loadCalls(), keys.saveCalls()]).toEqual([0, 0]);
  });

  it('creates one 32-byte key on the first write and keeps it out of plaintext', async () => {
    const { store, keys, file } = rig();

    await store.update(append('1'));

    expect(keys.saveCalls()).toBe(1);
    expect(keys.held()).toHaveLength(32);
    expect(file.text()).not.toContain('label 1');
    expect(file.text()).not.toContain('pass-1');
  });

  it('keeps the fingerprint, common name, label, passphrase and pfx out of the file bytes', async () => {
    const { store, file } = rig();
    const pfxBase64 = Buffer.from('distinctive-pfx-bytes-0123456789').toString(
      'base64',
    );
    const secrets = {
      fingerprint256: 'FP:DE:AD:BE:EF:01',
      commonName: 'GARCIA LOPEZ ANA - 12345678Z',
      label: 'My secret label',
      passphrase: 'correct-horse-battery',
      pfx: pfxBase64,
    };
    await store.update((contents) => ({
      next: { entries: [...contents.entries, vaultEntry('1', secrets)] },
      result: null,
    }));

    const bytes = file.text() ?? '';
    expect(parseEnvelope(bytes).keyId).toMatch(/^[0-9a-f]{16}$/u);
    for (const secret of Object.values(secrets)) {
      expect(bytes).not.toContain(secret);
    }
  });

  it('reuses the cached key for later reads and writes', async () => {
    const { store, keys } = rig();
    await store.update(append('1'));
    const loadsAfterFirst = keys.loadCalls();

    await store.update(append('2'));
    const contents = await store.load();

    expect(contents.entries.map((entry) => entry.id)).toEqual(['1', '2']);
    expect(keys.saveCalls()).toBe(1);
    expect(keys.loadCalls()).toBe(loadsAfterFirst);
  });

  it('reads an existing vault in a new process through the keystore key', async () => {
    const { build, keys } = rig();
    await build().update(append('1'));

    const reopened = await build().load();

    expect(reopened.entries[0]?.id).toBe('1');
    expect(keys.saveCalls()).toBe(1);
  });

  it('seals every write with a fresh IV even when the content is unchanged', async () => {
    const { store, file } = rig();
    await store.update(append('1'));
    const first = parseEnvelope(file.text() ?? '');

    await store.update((contents) => ({ next: contents, result: null }));
    const second = parseEnvelope(file.text() ?? '');

    expect(second.iv).not.toBe(first.iv);
    expect(second.data).not.toBe(first.data);
  });

  it('reports a tampered vault as unreadable and leaves the bytes alone', async () => {
    const { store, file, build } = rig();
    await store.update(append('1'));
    const envelope = parseEnvelope(file.text() ?? '');
    const flipped = Buffer.from(envelope.data, 'base64');
    flipped[0] = flipped.readUInt8(0) ^ 1;
    const tampered = JSON.stringify({
      ...envelope,
      data: flipped.toString('base64'),
    });
    file.overwrite(tampered);

    expect(await failureKind(build().load())).toBe('vault-unreadable');
    expect(await failureKind(build().update(append('2')))).toBe(
      'vault-unreadable',
    );
    expect(file.text()).toBe(tampered);
  });

  it('reports a vault sealed with a different key as unreadable', async () => {
    const { store, keys, build, file } = rig();
    await store.update(append('1'));
    const before = file.text();
    await keys.save(crypto.newKey());

    expect(await failureKind(build().load())).toBe('vault-unreadable');
    expect(file.text()).toBe(before);
  });

  it('reports a vanished key as key-missing, never makes a new one, and keeps the file', async () => {
    const { store, keys, build, file } = rig();
    await store.update(append('1'));
    const before = file.text();
    const savesBefore = keys.saveCalls();
    keys.forget();

    expect(await failureKind(build().load())).toBe('key-missing');
    expect(await failureKind(build().update(append('2')))).toBe('key-missing');
    expect(keys.saveCalls()).toBe(savesBefore);
    expect(file.text()).toBe(before);
  });

  it('removes the file when the last entry goes, without needing the keystore to write', async () => {
    const { store, file } = rig();
    await store.update(append('1'));

    await store.update(() => ({ next: { entries: [] }, result: null }));

    expect(file.text()).toBeNull();
    expect(file.removeCalls()).toBe(1);
  });

  it('applies concurrent updates one after another without losing any', async () => {
    const { store } = rig();

    await Promise.all([
      store.update(append('1')),
      store.update(append('2')),
      store.update(append('3')),
    ]);

    expect((await store.load()).entries.map((entry) => entry.id)).toEqual([
      '1',
      '2',
      '3',
    ]);
  });

  it('writes nothing when the mutation throws, and keeps working afterwards', async () => {
    const { store, file } = rig();
    await store.update(append('1'));
    const writes = file.writeCalls();

    const rejected = store.update(() => {
      throw new VaultFailure({ kind: 'certificate-missing' });
    });

    expect(await failureKind(rejected)).toBe('certificate-missing');
    expect(file.writeCalls()).toBe(writes);
    await store.update(append('2'));
    expect((await store.load()).entries).toHaveLength(2);
  });

  it('propagates a keystore failure on read and leaves the file untouched', async () => {
    const { store, keys, build, file } = rig();
    await store.update(append('1'));
    const before = file.text();
    keys.failWith({ kind: 'keystore-unavailable', reason: 'locked' });

    expect(await failureKind(build().load())).toBe('keystore-unavailable');
    expect(file.text()).toBe(before);
  });

  it('does not touch the keystore or the file when an empty vault stays empty', async () => {
    const { store, keys, file } = rig();

    await store.update(() => ({ next: { entries: [] }, result: null }));

    expect([keys.saveCalls(), file.writeCalls(), file.removeCalls()]).toEqual([
      0, 0, 0,
    ]);
  });

  describe('a vault reset while the app keeps running', () => {
    it('creates and stores a new key when the folder and its key are both gone', async () => {
      const { store, keys, file, build } = rig();
      await store.update(append('1'));
      await store.load();
      file.overwrite(null);
      keys.forget();

      await store.update(append('2'));

      expect(keys.held()).toHaveLength(32);
      const reopened = await build().load();
      expect(reopened.entries.map((entry) => entry.id)).toEqual(['2']);
    });

    it('reuses the keystore entry when only the vault file is gone, without a second key', async () => {
      const { store, keys, file, build } = rig();
      await store.update(append('1'));
      const original = keys.held();
      file.overwrite(null);

      await store.update(append('2'));

      expect(keys.held()).toEqual(original);
      expect(keys.saveCalls()).toBe(1);
      const reopened = await build().load();
      expect(reopened.entries.map((entry) => entry.id)).toEqual(['2']);
    });

    it('never makes a second key while the vault file still exists', async () => {
      const { store, keys } = rig();
      await store.update(append('1'));
      await store.update(append('2'));

      expect(keys.saveCalls()).toBe(1);
    });
  });
});
