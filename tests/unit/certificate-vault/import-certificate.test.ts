import { describe, expect, it } from 'vitest';
import {
  isVaultFailure,
  type VaultFailureDetail,
} from '../../../src/certificate-vault/domain/vault-errors.ts';
import { okInspection } from '../../support/certificate-vault-builders.ts';
import { createVaultRig } from '../../support/certificate-vault-rig.ts';

const PASSWORD = 'correct horse';
const OVERSIZE_BASE64 = 'A'.repeat(1_398_104);
const MAX_BASE64 = `${'A'.repeat(1_398_102)}==`;

const rigWith = () =>
  createVaultRig({
    files: {
      '/certs/a.p12': 'pfx-a',
      '/home/me/a.p12': 'pfx-a',
      '/certs/b.p12': 'pfx-b',
      '/certs/same.p12': 'pfx-same',
      '/certs/denied.p12': { kind: 'file-denied' },
      '/certs/wrong.p12': 'pfx-wrong',
      '/certs/text.p12': 'pfx-text',
      '/certs/odd.p12': 'pfx-odd',
      '/certs/big.p12': OVERSIZE_BASE64,
      '/certs/max.p12': MAX_BASE64,
    },
    inspections: {
      'pfx-a': okInspection({ fingerprint256: 'AA' }),
      'pfx-b': okInspection({
        fingerprint256: 'BB',
        subject: 'CN=Other Person',
      }),
      'pfx-same': okInspection({ fingerprint256: 'AA' }),
      'pfx-wrong': { kind: 'wrong-password' },
      'pfx-text': { kind: 'not-a-certificate' },
      'pfx-odd': { kind: 'unsupported' },
      [MAX_BASE64]: okInspection({ fingerprint256: 'MAX' }),
    },
  });

const failureOf = async (
  action: Promise<unknown>,
): Promise<VaultFailureDetail | undefined> => {
  try {
    await action;
  } catch (error) {
    if (isVaultFailure(error)) return error.failure;
    throw error;
  }
  return undefined;
};

describe('src/certificate-vault/application/import-certificate.ts', () => {
  describe('step 1: prepareImport', () => {
    it('returns a token, a suggested label and a secret-free preview, storing nothing', async () => {
      const { vault, file, keyStore, inspector } = rigWith();

      const pending = await vault.prepareImport({
        path: "'/certs/a.p12'",
        password: PASSWORD,
      });

      expect(pending.suggestedLabel).toBe('ANA GARCIA LOPEZ');
      expect(pending.preview).toEqual({
        commonName: 'GARCIA LOPEZ ANA - 12345678Z',
        validTo: '2027-06-01T00:00:00.000Z',
        status: 'valid',
        daysLeft: 180,
      });
      expect(JSON.stringify(pending)).not.toContain(PASSWORD);
      expect(JSON.stringify(pending)).not.toContain('pfx-a');
      expect(file.text()).toBeNull();
      expect([keyStore.loadCalls(), keyStore.saveCalls()]).toEqual([0, 0]);
      expect(inspector.calls).toEqual([
        { pfxBase64: 'pfx-a', passphrase: PASSWORD },
      ]);
    });

    it('normalizes the typed path before reading', async () => {
      const { vault, reader } = rigWith();

      await vault.prepareImport({ path: '~/a.p12', password: 'x' });

      expect(reader.paths).toEqual(['/home/me/a.p12']);
    });

    it('suggests a label that does not collide with a stored one', async () => {
      const { vault } = rigWith();
      const first = await vault.prepareImport({
        path: '/certs/a.p12',
        password: 'x',
      });
      await vault.commitImport(first.token, 'Other Person');

      const second = await vault.prepareImport({
        path: '/certs/b.p12',
        password: 'x',
      });

      expect(second.suggestedLabel).toBe('Other Person (2)');
    });

    it.each([
      ['/certs/missing.p12', 'file-missing'],
      ['/certs/denied.p12', 'file-denied'],
      ['/certs/big.p12', 'file-too-large'],
    ] as const)(
      'reports %s as %s before the inspector runs',
      async (path, kind) => {
        const { vault, inspector } = rigWith();

        expect(
          await failureOf(vault.prepareImport({ path, password: 'x' })),
        ).toEqual({ kind });
        expect(inspector.calls).toEqual([]);
      },
    );

    it('accepts a file of exactly 1 MiB', async () => {
      const { vault, inspector } = rigWith();

      await vault.prepareImport({ path: '/certs/max.p12', password: 'x' });

      expect(inspector.calls).toHaveLength(1);
    });

    it.each([
      ['/certs/wrong.p12', 'wrong-password'],
      ['/certs/text.p12', 'not-a-certificate'],
      ['/certs/odd.p12', 'unsupported'],
    ] as const)('reports %s as %s', async (path, kind) => {
      const { vault } = rigWith();

      expect(
        await failureOf(vault.prepareImport({ path, password: 'x' })),
      ).toEqual({ kind });
    });

    it('never touches the keystore, reads or writes the vault on a step 1 file or inspection failure', async () => {
      const { vault, keyStore, file } = rigWith();
      const paths = [
        '/certs/missing.p12',
        '/certs/denied.p12',
        '/certs/big.p12',
        '/certs/wrong.p12',
        '/certs/text.p12',
        '/certs/odd.p12',
      ];

      for (const path of paths) {
        await failureOf(vault.prepareImport({ path, password: 'x' }));
      }

      expect([keyStore.loadCalls(), keyStore.saveCalls()]).toEqual([0, 0]);
      expect([file.writeCalls(), file.readCalls()]).toEqual([0, 0]);
    });

    it('leaves no slot after a failure, even if an earlier prepare succeeded', async () => {
      const { vault } = rigWith();
      const earlier = await vault.prepareImport({
        path: '/certs/a.p12',
        password: 'x',
      });

      await failureOf(
        vault.prepareImport({ path: '/certs/wrong.p12', password: 'x' }),
      );

      await expect(vault.commitImport(earlier.token, 'Label')).rejects.toThrow(
        'Unknown pending import token.',
      );
    });

    it('refuses a certificate already in the vault, naming its label', async () => {
      const { vault, file } = rigWith();
      const first = await vault.prepareImport({
        path: '/certs/a.p12',
        password: 'x',
      });
      await vault.commitImport(first.token, 'FNMT personal');
      const writes = file.writeCalls();

      const outcome = await failureOf(
        vault.prepareImport({ path: '/certs/same.p12', password: 'x' }),
      );

      expect(outcome).toEqual({ kind: 'duplicate', label: 'FNMT personal' });
      expect(file.writeCalls()).toBe(writes);
      expect(await vault.list()).toHaveLength(1);
    });

    it('replaces the previous pending import, so the old token is unknown', async () => {
      const { vault } = rigWith();
      const first = await vault.prepareImport({
        path: '/certs/a.p12',
        password: 'x',
      });
      const second = await vault.prepareImport({
        path: '/certs/b.p12',
        password: 'x',
      });

      await expect(vault.commitImport(first.token, 'L')).rejects.toThrow(Error);
      expect((await vault.commitImport(second.token, 'L')).label).toBe('L');
    });
  });

  describe('step 2: commitImport', () => {
    it('stores the label and the exact inspected bytes, then empties the slot', async () => {
      const { vault, file } = rigWith();
      const pending = await vault.prepareImport({
        path: '/certs/a.p12',
        password: PASSWORD,
      });

      const summary = await vault.commitImport(pending.token, '  Work cert ');

      expect(summary).toMatchObject({
        label: 'Work cert',
        commonName: 'GARCIA LOPEZ ANA - 12345678Z',
        fingerprint256: 'AA',
        importedAt: '2026-12-03T10:00:00.000Z',
        status: 'valid',
      });
      expect(file.text()).not.toContain('Work cert');
      const unlocked = await vault.unlockForUse(summary.id);
      expect(unlocked.pfxBase64).toBe('pfx-a');
      expect(unlocked.passphrase).toBe(PASSWORD);
      const reuse = await vault.commitImport(pending.token, 'Again').then(
        () => null,
        (error: unknown) => error,
      );
      expect(reuse).toBeInstanceOf(Error);
      expect(isVaultFailure(reuse)).toBe(false);
      expect((reuse as Error).message).toBe('Unknown pending import token.');
    });

    it('creates exactly one 32-byte key on the first import and reuses it on the second', async () => {
      const { vault, keyStore } = rigWith();
      const first = await vault.prepareImport({
        path: '/certs/a.p12',
        password: 'x',
      });
      await vault.commitImport(first.token, 'One');
      const key = keyStore.held();

      const second = await vault.prepareImport({
        path: '/certs/b.p12',
        password: 'x',
      });
      await vault.commitImport(second.token, 'Two');

      expect(key).toHaveLength(32);
      expect(keyStore.saveCalls()).toBe(1);
      expect(keyStore.held()).toEqual(key);
    });

    it('keeps the inspection after an invalid label so it can be saved again without re-reading', async () => {
      const { vault, inspector, reader, file } = rigWith();
      const pending = await vault.prepareImport({
        path: '/certs/a.p12',
        password: 'x',
      });

      const outcome = await failureOf(vault.commitImport(pending.token, '   '));
      const saved = await vault.commitImport(pending.token, 'Fixed');

      expect(outcome).toEqual({
        kind: 'invalid-label',
        problem: 'format',
        label: '   ',
      });
      expect(saved.label).toBe('Fixed');
      expect(inspector.calls).toHaveLength(1);
      expect(reader.paths).toHaveLength(1);
      expect(file.writeCalls()).toBe(1);
    });

    it('refuses a label that collides case-insensitively and changes nothing', async () => {
      const { vault, file } = rigWith();
      const first = await vault.prepareImport({
        path: '/certs/a.p12',
        password: 'x',
      });
      await vault.commitImport(first.token, 'FNMT');
      const before = file.text();
      const second = await vault.prepareImport({
        path: '/certs/b.p12',
        password: 'x',
      });

      const outcome = await failureOf(vault.commitImport(second.token, 'fnmt'));

      expect(outcome).toEqual({
        kind: 'invalid-label',
        problem: 'collision',
        label: 'fnmt',
      });
      expect(file.text()).toBe(before);
    });

    it('creates no key when the label is invalid', async () => {
      const { vault, keyStore } = rigWith();
      const pending = await vault.prepareImport({
        path: '/certs/a.p12',
        password: 'x',
      });

      await failureOf(vault.commitImport(pending.token, ''));

      expect(keyStore.saveCalls()).toBe(0);
    });

    it('rechecks for a duplicate saved by another process after step 1', async () => {
      const rig = rigWith();
      const other = rig.build();
      const pending = await rig.vault.prepareImport({
        path: '/certs/a.p12',
        password: 'x',
      });
      const raced = await other.prepareImport({
        path: '/certs/same.p12',
        password: 'x',
      });
      await other.commitImport(raced.token, 'Winner');

      const outcome = await failureOf(
        rig.vault.commitImport(pending.token, 'Loser'),
      );

      expect(outcome).toEqual({ kind: 'duplicate', label: 'Winner' });
      expect(await rig.vault.list()).toHaveLength(1);
    });

    it('fails with keystore-unavailable and writes no vault file', async () => {
      const { vault, keyStore, file } = rigWith();
      const pending = await vault.prepareImport({
        path: '/certs/a.p12',
        password: 'x',
      });
      keyStore.failWith({ kind: 'keystore-unavailable', reason: 'locked' });

      const outcome = await failureOf(vault.commitImport(pending.token, 'L'));

      expect(outcome).toEqual({
        kind: 'keystore-unavailable',
        reason: 'locked',
      });
      expect(file.text()).toBeNull();
      expect(file.writeCalls()).toBe(0);
    });

    it('treats an unknown token as a programming error', async () => {
      const { vault } = rigWith();

      await expect(vault.commitImport('nope', 'L')).rejects.toThrow(Error);
    });
  });

  describe('discardImport', () => {
    it('empties the slot so the token can no longer be saved', async () => {
      const { vault } = rigWith();
      const pending = await vault.prepareImport({
        path: '/certs/a.p12',
        password: 'x',
      });

      vault.discardImport(pending.token);

      await expect(vault.commitImport(pending.token, 'L')).rejects.toThrow(
        Error,
      );
    });
  });
});
