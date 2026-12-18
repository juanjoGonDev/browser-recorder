import { describe, expect, it } from 'vitest';
import { VaultFailure } from '../../../src/certificate-vault/domain/vault-errors.ts';
import {
  createFakeFileReader,
  createFakeInspector,
  createMemoryKeyStore,
  createMemoryVaultFile,
} from '../../support/memory-certificate-vault.ts';

describe('tests/support/memory-certificate-vault.ts', () => {
  it('key store: counts calls, round-trips a copy and can fail or forget', async () => {
    const store = createMemoryKeyStore();

    expect(await store.load()).toBeNull();
    await store.save(new Uint8Array([1, 2, 3]));
    expect(await store.load()).toEqual(new Uint8Array([1, 2, 3]));
    expect([store.loadCalls(), store.saveCalls()]).toEqual([2, 1]);
    store.failWith({ kind: 'keystore-unavailable', reason: 'locked' });
    await expect(store.load()).rejects.toBeInstanceOf(VaultFailure);
    await expect(store.save(new Uint8Array([9]))).rejects.toBeInstanceOf(
      VaultFailure,
    );
    store.failWith(null);
    store.forget();
    expect(await store.load()).toBeNull();
  });

  it('vault file: stores text, counts, overwrites and removes', async () => {
    const file = createMemoryVaultFile();

    expect(await file.read()).toBeNull();
    await file.write('one');
    expect(file.text()).toBe('one');
    file.overwrite('two');
    expect(await file.read()).toBe('two');
    await file.remove();
    expect(file.text()).toBeNull();
    expect([file.readCalls(), file.writeCalls(), file.removeCalls()]).toEqual([
      2, 1, 1,
    ]);
  });

  it('inspector: answers by content, records secrets it was given', async () => {
    const inspector = createFakeInspector({
      good: {
        kind: 'ok',
        subject: 'CN=A',
        issuer: 'CN=CA',
        validFrom: '2026-01-01T00:00:00Z',
        validTo: '2027-01-01T00:00:00Z',
        fingerprint256: 'AA',
      },
    });

    expect((await inspector.inspect('good', 'pw')).kind).toBe('ok');
    expect(await inspector.inspect('other', 'pw')).toEqual({
      kind: 'not-a-certificate',
    });
    expect(inspector.calls).toHaveLength(2);
  });

  it('file reader: returns content, throws typed failures, records paths', async () => {
    const reader = createFakeFileReader({
      '/a.p12': 'YQ==',
      '/denied.p12': { kind: 'file-denied' },
    });

    expect(await reader.read('/a.p12')).toBe('YQ==');
    await expect(reader.read('/denied.p12')).rejects.toMatchObject({
      failure: { kind: 'file-denied' },
    });
    await expect(reader.read('/missing.p12')).rejects.toMatchObject({
      failure: { kind: 'file-missing' },
    });
    expect(reader.paths).toEqual(['/a.p12', '/denied.p12', '/missing.p12']);
  });
});
