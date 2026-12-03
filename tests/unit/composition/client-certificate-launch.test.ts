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
    loadFailure?: VaultFailureDetail | null;
    notice?: string | null;
  } = {},
) {
  const unlockForUse = vi.fn((): Promise<UnlockedCertificate> =>
    options.failure === undefined
      ? Promise.resolve({
          summary: summaryOf(options.summary),
          pfxBase64: PFX,
          passphrase: PASSPHRASE,
        })
      : Promise.reject(new VaultFailure(options.failure)),
  );
  const check = vi.fn(() => options.loadFailure ?? null);
  const source = createClientCertificateSource({
    vault: { unlockForUse },
    loadCheck: { check },
    platform: 'darwin',
    vaultFolder: VAULT_FOLDER,
    noticeFor: () => options.notice ?? null,
  });
  return { source, unlockForUse, check };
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
    const { source, check } = setup({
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
    expect(check).not.toHaveBeenCalled();
  });

  it('refuses a certificate this Node.js cannot load and appends the relaunch notice', async () => {
    const { source } = setup({
      loadFailure: { kind: 'legacy-provider-unavailable' },
      notice: 'The relaunch failed.',
    });
    const error = await failureOf(source.handoffFor(ASSIGNED));
    expect(error.message).toBe(
      'The certificate "Work cert" uses legacy encryption and this Node.js cannot load the OpenSSL legacy provider. Re-export it with AES-256 or use a Node.js build that includes the legacy provider. The relaunch failed.',
    );
  });

  it('keeps the legacy text bare when there is no relaunch notice', async () => {
    const { source } = setup({
      loadFailure: { kind: 'legacy-provider-unavailable' },
    });
    const error = await failureOf(source.handoffFor(ASSIGNED));
    expect(error.message).not.toContain('relaunch');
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
      loadCheck: { check: () => null },
      platform: 'linux',
      vaultFolder: VAULT_FOLDER,
    });
    await expect(source.handoffFor(ASSIGNED)).rejects.toBe(boom);
  });
});
