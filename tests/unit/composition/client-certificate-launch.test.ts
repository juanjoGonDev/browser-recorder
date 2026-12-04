import { describe, expect, it, vi } from 'vitest';

import type { UnlockedCertificate } from '../../../src/certificate-vault/application/certificate-vault.ts';
import type { CertificateSummary } from '../../../src/certificate-vault/domain/certificate-summary.ts';
import {
  VaultFailure,
  type VaultFailureDetail,
} from '../../../src/certificate-vault/domain/vault-errors.ts';
import {
  createClientCertificateSource,
  isCertificateUseError,
} from '../../../src/composition/client-certificate-launch.ts';
import { createFakeServerTrust } from '../../support/fake-server-trust.ts';
import { recordingOf } from '../../support/golden-recordings.ts';

const PASSPHRASE = 'hunter2-secret';
const PFX = 'UEZYLUJBU0U2NA==';
const VAULT_FOLDER = '/home/me/.browser-recorder/vault';
const ASSIGNED = recordingOf([], {
  name: 'Demo',
  slug: 'demo',
  certificate: {
    id: 'c1',
    origins: ['https://a.example', 'https://b.example'],
  },
});

function summaryOf(
  overrides: Partial<CertificateSummary> = {},
): CertificateSummary {
  return {
    id: 'c1',
    label: 'Work cert',
    commonName: 'Someone',
    issuer: 'CN=CA',
    validFrom: '2026-01-01T00:00:00.000Z',
    validTo: '2027-06-01T00:00:00.000Z',
    fingerprint256: 'AA',
    importedAt: '2026-06-01T00:00:00.000Z',
    status: 'valid',
    daysLeft: 200,
    ...overrides,
  };
}

function setup(
  options: {
    summary?: Partial<CertificateSummary>;
    failure?: VaultFailureDetail;
    trust?: ReturnType<typeof createFakeServerTrust>;
  } = {},
) {
  const trust = options.trust ?? createFakeServerTrust();
  const unlockForUse = vi.fn((): Promise<UnlockedCertificate> =>
    options.failure === undefined
      ? Promise.resolve({
          summary: summaryOf(options.summary),
          pfxBase64: PFX,
          passphrase: PASSPHRASE,
        })
      : Promise.reject(new VaultFailure(options.failure)),
  );
  const source = createClientCertificateSource({
    vault: { unlockForUse },
    platform: 'darwin',
    vaultFolder: VAULT_FOLDER,
    completeChains: trust.complete,
  });
  return { source, unlockForUse, trust };
}

async function failureOf(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new Error('expected a rejection');
}

describe('src/composition/client-certificate-launch.ts', () => {
  it('answers null and never opens the vault for an unassigned recording', async () => {
    const { source, unlockForUse } = setup();
    const result = await source.handoffFor(recordingOf([]));
    expect(result).toBeNull();
    expect(unlockForUse).not.toHaveBeenCalled();
  });

  it('hands over the decrypted certificate with the recording origins', async () => {
    const { source, unlockForUse } = setup();
    const result = await source.handoffFor(ASSIGNED);
    expect(unlockForUse).toHaveBeenCalledWith('c1');
    expect(result).toStrictEqual({
      handoff: {
        label: 'Work cert',
        pfxBase64: PFX,
        passphrase: PASSPHRASE,
        origins: ['https://a.example', 'https://b.example'],
        extraCaCertificates: [],
      },
      warnings: [],
    });
  });

  it('warns once with the label and the days left when it expires soon', async () => {
    const { source } = setup({
      summary: { status: 'expiring-soon', daysLeft: 10 },
    });
    const result = await source.handoffFor(ASSIGNED);
    expect(result?.warnings).toStrictEqual([
      'The certificate "Work cert" expires in 10 days.',
    ]);
  });

  it('refuses an expired certificate naming the label and the date', async () => {
    const { source } = setup({
      summary: {
        status: 'expired',
        daysLeft: -3,
        validTo: '2026-11-30T00:00:00.000Z',
      },
    });
    const error = await failureOf(source.handoffFor(ASSIGNED));
    expect(isCertificateUseError(error)).toBe(true);
    expect(error.message).toBe(
      'The certificate "Work cert" expired on 2026-11-30. Import the renewed one and assign it with c in the library.',
    );
  });

  it.each([
    [
      { kind: 'certificate-missing' } as const,
      /no longer in the vault.*"Demo"|"Demo".*no longer in the vault/u,
    ],
    [
      { kind: 'vault-unreadable' } as const,
      new RegExp(`Delete ${VAULT_FOLDER}`, 'u'),
    ],
    [
      { kind: 'key-missing' } as const,
      new RegExp(`Delete ${VAULT_FOLDER}`, 'u'),
    ],
    [{ kind: 'keystore-unavailable', reason: 'locked' } as const, /keychain/u],
  ])(
    'turns the vault failure %j into one secret-free line',
    async (failure, pattern) => {
      const { source } = setup({ failure });
      const error = await failureOf(source.handoffFor(ASSIGNED));
      expect(error.message).toMatch(pattern);
      expect(error.message).not.toContain('\n');
      expect(error.message).not.toContain(PASSPHRASE);
      expect(error.message).not.toContain(PFX);
    },
  );

  it('rethrows an unexpected error untouched', async () => {
    const boom = new Error('disk on fire');
    const unlockForUse = vi.fn(() => Promise.reject(boom));
    const source = createClientCertificateSource({
      vault: { unlockForUse },
      platform: 'linux',
      vaultFolder: VAULT_FOLDER,
      completeChains: createFakeServerTrust().complete,
    });
    await expect(source.handoffFor(ASSIGNED)).rejects.toBe(boom);
  });

  describe('server chain completion', () => {
    it('completes the chains of the assigned origins once, after the unlock', async () => {
      const trust = createFakeServerTrust({ result: ['PEM-A', 'PEM-B'] });
      const { source } = setup({ trust });
      const result = await source.handoffFor(ASSIGNED);
      expect(trust.completeCalls).toEqual([
        ['https://a.example', 'https://b.example'],
      ]);
      expect(result?.handoff.extraCaCertificates).toEqual(['PEM-A', 'PEM-B']);
    });

    it('hands over an empty list when nothing was completed', async () => {
      const trust = createFakeServerTrust({ result: [] });
      const { source } = setup({ trust });
      const result = await source.handoffFor(ASSIGNED);
      expect(trust.completeCalls).toHaveLength(1);
      expect(result?.handoff.extraCaCertificates).toEqual([]);
    });

    it('never completes for an unassigned recording', async () => {
      const trust = createFakeServerTrust({ result: ['PEM-A'] });
      const { source } = setup({ trust });
      await source.handoffFor(recordingOf([]));
      expect(trust.completeCalls).toEqual([]);
    });

    it('never completes for an expired certificate or a vault failure', async () => {
      const expired = createFakeServerTrust({ result: ['PEM-A'] });
      await failureOf(
        setup({
          trust: expired,
          summary: { status: 'expired', daysLeft: -1 },
        }).source.handoffFor(ASSIGNED),
      );
      const locked = createFakeServerTrust({ result: ['PEM-A'] });
      await failureOf(
        setup({
          trust: locked,
          failure: { kind: 'vault-unreadable' },
        }).source.handoffFor(ASSIGNED),
      );
      expect(expired.completeCalls).toEqual([]);
      expect(locked.completeCalls).toEqual([]);
    });

    it('launches with an empty list when the completion rejects', async () => {
      const trust = createFakeServerTrust({ shouldReject: true });
      const { source } = setup({ trust });
      const result = await source.handoffFor(ASSIGNED);
      expect(trust.completeCalls).toHaveLength(1);
      expect(result?.handoff.extraCaCertificates).toEqual([]);
    });
  });
});
