import { describe, expect, it } from 'vitest';
import { parseEnvelope } from '../../../src/certificate-vault/domain/vault-envelope.ts';
import { isVaultFailure } from '../../../src/certificate-vault/domain/vault-errors.ts';
import { okInspection } from '../../support/certificate-vault-builders.ts';
import {
  createVaultRig,
  type VaultRig,
} from '../../support/certificate-vault-rig.ts';

const rigWith = (): VaultRig =>
  createVaultRig({
    files: {
      '/a.p12': 'pfx-a',
      '/b.p12': 'pfx-b',
      '/old.p12': 'pfx-old',
    },
    inspections: {
      'pfx-a': okInspection({
        fingerprint256: 'AA',
        validTo: '2027-03-01T00:00:00.000Z',
      }),
      'pfx-b': okInspection({
        fingerprint256: 'BB',
        validTo: '2026-12-20T00:00:00.000Z',
      }),
      'pfx-old': okInspection({
        fingerprint256: 'OLD',
        validTo: '2026-11-01T00:00:00.000Z',
      }),
    },
  });

const importAs = async (
  rig: VaultRig,
  path: string,
  label: string,
): Promise<string> => {
  const pending = await rig.vault.prepareImport({ path, password: 'pw' });
  return (await rig.vault.commitImport(pending.token, label)).id;
};

const kindOf = async (action: Promise<unknown>): Promise<string> => {
  try {
    await action;
  } catch (error) {
    if (isVaultFailure(error)) return error.failure.kind;
    throw error;
  }
  return 'no failure';
};

describe('src/certificate-vault/application/certificate-vault.ts', () => {
  describe('list', () => {
    it('is empty without touching the keystore when there is no vault file', async () => {
      const { vault, keyStore } = rigWith();
      keyStore.failWith({ kind: 'keystore-unavailable', reason: 'failed' });

      expect(await vault.list()).toEqual([]);
      expect(keyStore.loadCalls()).toBe(0);
    });

    it('lists label, CN, expiry and status with the injected clock, without secrets', async () => {
      const rig = rigWith();
      await importAs(rig, '/a.p12', 'Valid');
      await importAs(rig, '/b.p12', 'Soon');
      await importAs(rig, '/old.p12', 'Gone');

      const listed = await rig.vault.list();

      expect(listed.map((item) => [item.label, item.status])).toEqual([
        ['Valid', 'valid'],
        ['Soon', 'expiring-soon'],
        ['Gone', 'expired'],
      ]);
      expect(JSON.stringify(listed)).not.toContain('pfx-a');
      expect(JSON.stringify(listed)).not.toContain('pw');
    });
  });

  describe('rename', () => {
    it('renames any status and rewrites the file with a fresh IV', async () => {
      const rig = rigWith();
      const expiredId = await importAs(rig, '/old.p12', 'Gone');
      const validId = await importAs(rig, '/a.p12', 'Valid');
      const before = parseEnvelope(rig.file.text() ?? '');

      const renamedExpired = await rig.vault.rename(
        expiredId,
        'Gone (renewed)',
      );
      const renamedValid = await rig.vault.rename(validId, 'FNMT personal');

      expect(renamedExpired.status).toBe('expired');
      expect(renamedValid.label).toBe('FNMT personal');
      expect(parseEnvelope(rig.file.text() ?? '').iv).not.toBe(before.iv);
      expect((await rig.vault.list()).map((item) => item.label)).toEqual([
        'Gone (renewed)',
        'FNMT personal',
      ]);
    });

    it('keeps identity and fingerprint', async () => {
      const rig = rigWith();
      const id = await importAs(rig, '/a.p12', 'A');

      const renamed = await rig.vault.rename(id, 'B');

      expect(renamed.id).toBe(id);
      expect(renamed.fingerprint256).toBe('AA');
    });

    it('accepts a case change of its own label but refuses a collision', async () => {
      const rig = rigWith();
      const a = await importAs(rig, '/a.p12', 'A');
      await importAs(rig, '/b.p12', 'B');
      const before = rig.file.text();

      expect((await rig.vault.rename(a, 'a')).label).toBe('a');
      const outcome = rig.vault.rename(a, 'b');

      expect(await kindOf(outcome)).toBe('invalid-label');
      expect((await rig.vault.list()).map((item) => item.label)).toEqual([
        'a',
        'B',
      ]);
      expect(rig.file.text()).not.toBe(before);
    });

    it('refuses an invalid label without writing', async () => {
      const rig = rigWith();
      const id = await importAs(rig, '/a.p12', 'A');
      const writes = rig.file.writeCalls();

      expect(await kindOf(rig.vault.rename(id, ''))).toBe('invalid-label');
      expect(rig.file.writeCalls()).toBe(writes);
    });

    it('fails with certificate-missing for an unknown id and writes nothing', async () => {
      const rig = rigWith();
      await importAs(rig, '/a.p12', 'A');
      const writes = rig.file.writeCalls();

      expect(await kindOf(rig.vault.rename('ghost', 'X'))).toBe(
        'certificate-missing',
      );
      expect(rig.file.writeCalls()).toBe(writes);
    });

    it('fails with certificate-missing on an empty vault without writing', async () => {
      const rig = rigWith();

      expect(await kindOf(rig.vault.rename('ghost', 'X'))).toBe(
        'certificate-missing',
      );
      expect(rig.file.writeCalls()).toBe(0);
    });
  });

  describe('remove', () => {
    it('removes one entry and keeps the other', async () => {
      const rig = rigWith();
      const a = await importAs(rig, '/a.p12', 'A');
      await importAs(rig, '/b.p12', 'B');

      await rig.vault.remove(a);

      expect((await rig.vault.list()).map((item) => item.label)).toEqual(['B']);
    });

    it('deletes vault.json with the last entry, so listing needs no keystore', async () => {
      const rig = rigWith();
      const a = await importAs(rig, '/a.p12', 'A');

      await rig.vault.remove(a);
      rig.keyStore.failWith({ kind: 'keystore-unavailable', reason: 'failed' });

      expect(rig.file.text()).toBeNull();
      expect(await rig.build().list()).toEqual([]);
    });

    it('fails with certificate-missing for an unknown id and writes nothing', async () => {
      const rig = rigWith();
      await importAs(rig, '/a.p12', 'A');
      const writes = rig.file.writeCalls();

      expect(await kindOf(rig.vault.remove('ghost'))).toBe(
        'certificate-missing',
      );
      expect(rig.file.writeCalls()).toBe(writes);
    });
  });

  describe('unlockForUse', () => {
    it('returns the secrets with a summary, expired included, for the use layer to judge', async () => {
      const rig = rigWith();
      const gone = await importAs(rig, '/old.p12', 'Gone');
      const valid = await importAs(rig, '/a.p12', 'Valid');

      const expired = await rig.vault.unlockForUse(gone);
      const fine = await rig.vault.unlockForUse(valid);

      expect(expired.summary.status).toBe('expired');
      expect(fine.summary.status).toBe('valid');
      expect(fine.pfxBase64).toBe('pfx-a');
      expect(fine.passphrase).toBe('pw');
    });

    it('fails with certificate-missing for an unknown id', async () => {
      const rig = rigWith();

      expect(await kindOf(rig.vault.unlockForUse('ghost'))).toBe(
        'certificate-missing',
      );
    });

    it('surfaces key-missing without touching the file', async () => {
      const rig = rigWith();
      const id = await importAs(rig, '/a.p12', 'A');
      const before = rig.file.text();
      rig.keyStore.forget();

      expect(await kindOf(rig.build().unlockForUse(id))).toBe('key-missing');
      expect(rig.file.text()).toBe(before);
    });
  });
});
