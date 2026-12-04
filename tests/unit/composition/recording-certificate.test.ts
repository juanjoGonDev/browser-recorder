import { describe, expect, it, vi } from 'vitest';
import { VaultFailure } from '../../../src/certificate-vault/domain/vault-errors.ts';
import type { VaultFailureDetail } from '../../../src/certificate-vault/domain/vault-errors.ts';
import type { UnlockedCertificate } from '../../../src/certificate-vault/application/certificate-vault.ts';
import type { CertificateStatus } from '../../../src/certificate-vault/domain/certificate-status.ts';
import {
  prepareRecordingCertificate,
  withCertificateAssignment,
} from '../../../src/composition/recording-certificate.ts';
import type {
  RecordingCertificateDeps,
  PreparedRecordingCertificate,
} from '../../../src/composition/recording-certificate.ts';
import type { RecordingSink } from '../../../src/recording-capture/application/ports/recording-sink.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import {
  createFakeServerTrust,
  type FakeServerTrust,
} from '../../support/fake-server-trust.ts';
import { recordingOf } from '../../support/golden-recordings.ts';

const PASSPHRASE = 'hunter2-known-passphrase';
const PFX_BASE64 = 'UEZYLUJZVEVTLU5PVC1GT1ItRklMRVM=';
const NOTICE = 'The automatic relaunch with the legacy provider failed.';
const CHOICE = { id: 'c1', origins: ['https://a.test'] } as const;

const unlocked = (
  status: CertificateStatus,
  daysLeft = 100,
): UnlockedCertificate => ({
  summary: {
    id: 'c1',
    label: 'FNMT personal',
    commonName: 'Someone',
    issuer: 'CA',
    validFrom: '2026-01-01T00:00:00.000Z',
    validTo: '2026-11-30T00:00:00.000Z',
    fingerprint256: 'FP',
    importedAt: '2026-06-01T00:00:00.000Z',
    status,
    daysLeft,
  },
  pfxBase64: PFX_BASE64,
  passphrase: PASSPHRASE,
});

interface Rig {
  readonly deps: RecordingCertificateDeps;
  readonly unlockForUse: ReturnType<typeof vi.fn>;
  readonly check: ReturnType<typeof vi.fn>;
}

function rigOf(
  outcome: () => Promise<UnlockedCertificate>,
  options: {
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly loadFailure?: VaultFailureDetail | null;
    readonly hasSpawnFailed?: boolean;
    readonly serverTrust?: FakeServerTrust;
  } = {},
): Rig {
  const unlockForUse = vi.fn(outcome);
  const check = vi.fn(() => options.loadFailure ?? null);
  return {
    unlockForUse,
    check,
    deps: {
      vault: { unlockForUse },
      tlsCheck: { check },
      env: options.env ?? {},
      completeChains: (options.serverTrust ?? createFakeServerTrust()).complete,
      messageContext: { platform: 'linux', vaultFolder: '/data/certificates' },
      relaunchNotice: {
        rememberSpawnFailure: () => undefined,
        noticeFor: (kind) =>
          options.hasSpawnFailed === true &&
          kind === 'legacy-provider-unavailable'
            ? NOTICE
            : null,
      },
    },
  };
}

const failureOf = (
  result: PreparedRecordingCertificate,
): Extract<PreparedRecordingCertificate, { isReady: false }> => {
  if (result.isReady) throw new Error('expected a failure');
  return result;
};

describe('src/composition/recording-certificate.ts', () => {
  describe('prepareRecordingCertificate', () => {
    it('hands the unlocked certificate to the launch with the chosen origins', async () => {
      const rig = rigOf(() => Promise.resolve(unlocked('valid')));

      const result = await prepareRecordingCertificate(rig.deps, CHOICE);

      expect(result).toEqual({
        isReady: true,
        handoff: {
          label: 'FNMT personal',
          pfxBase64: PFX_BASE64,
          passphrase: PASSPHRASE,
          origins: ['https://a.test'],
          extraCaCertificates: [],
        },
        warning: null,
      });
      expect(rig.check).toHaveBeenCalledWith(PFX_BASE64, PASSPHRASE);
    });

    describe('server chain completion', () => {
      it('completes the chosen origins and carries the PEMs in the hand-off', async () => {
        const serverTrust = createFakeServerTrust({ result: ['PEM-ONE'] });
        const rig = rigOf(() => Promise.resolve(unlocked('valid')), {
          serverTrust,
        });
        const result = await prepareRecordingCertificate(rig.deps, CHOICE);
        expect(serverTrust.completeCalls).toEqual([['https://a.test']]);
        expect(result).toMatchObject({
          isReady: true,
          handoff: { extraCaCertificates: ['PEM-ONE'] },
        });
      });

      it('carries an empty list when the completion rejects', async () => {
        const serverTrust = createFakeServerTrust({ shouldReject: true });
        const rig = rigOf(() => Promise.resolve(unlocked('valid')), {
          serverTrust,
        });
        const result = await prepareRecordingCertificate(rig.deps, CHOICE);
        expect(serverTrust.completeCalls).toHaveLength(1);
        expect(result).toMatchObject({
          isReady: true,
          handoff: { extraCaCertificates: [] },
        });
      });

      it.each([
        ['DEBUG logging', { env: { DEBUG: 'pw:channel' } }, 'valid'],
        ['an expired certificate', {}, 'expired'],
        [
          'a certificate that cannot load',
          { loadFailure: { kind: 'legacy-provider-unavailable' } as const },
          'valid',
        ],
      ] as const)('never completes for %s', async (_name, options, status) => {
        const serverTrust = createFakeServerTrust({ result: ['PEM-ONE'] });
        const rig = rigOf(() => Promise.resolve(unlocked(status)), {
          ...options,
          serverTrust,
        });
        await prepareRecordingCertificate(rig.deps, CHOICE);
        expect(serverTrust.completeCalls).toEqual([]);
      });
    });

    it('starts with a warning when the certificate expires soon', async () => {
      const rig = rigOf(() => Promise.resolve(unlocked('expiring-soon', 10)));

      const result = await prepareRecordingCertificate(rig.deps, CHOICE);

      expect(result).toMatchObject({
        isReady: true,
        warning: 'The certificate "FNMT personal" expires in 10 days.',
      });
    });

    it('refuses while DEBUG is set, before the certificate is unlocked', async () => {
      const rig = rigOf(() => Promise.resolve(unlocked('valid')), {
        env: { DEBUG: 'pw:channel' },
      });

      const failure = failureOf(
        await prepareRecordingCertificate(rig.deps, CHOICE),
      );

      expect(failure.failure).toEqual({ kind: 'debug-logging-enabled' });
      expect(failure.message).toContain('DEBUG');
      expect(rig.unlockForUse).not.toHaveBeenCalled();
      expect(rig.check).not.toHaveBeenCalled();
    });

    it('proceeds when DEBUG is empty', async () => {
      const rig = rigOf(() => Promise.resolve(unlocked('valid')), {
        env: { DEBUG: '' },
      });

      const result = await prepareRecordingCertificate(rig.deps, CHOICE);

      expect(result.isReady).toBe(true);
    });

    it('refuses an expired certificate, naming its label and expiry date', async () => {
      const rig = rigOf(() => Promise.resolve(unlocked('expired', -3)));

      const failure = failureOf(
        await prepareRecordingCertificate(rig.deps, CHOICE),
      );

      expect(failure.failure).toEqual({ kind: 'certificate-expired' });
      expect(failure.message).toContain('FNMT personal');
      expect(failure.message).toContain('2026-11-30');
      expect(rig.check).not.toHaveBeenCalled();
    });

    it.each<VaultFailureDetail>([
      { kind: 'certificate-missing' },
      { kind: 'vault-unreadable' },
      { kind: 'key-missing' },
      { kind: 'keystore-unavailable', reason: 'locked' },
    ])('reports the vault failure $kind', async (detail) => {
      const rig = rigOf(() => Promise.reject(new VaultFailure(detail)));

      const failure = failureOf(
        await prepareRecordingCertificate(rig.deps, CHOICE),
      );

      expect(failure.failure).toEqual(detail);
      expect(failure.message.length).toBeGreaterThan(0);
      expect(failure.message).not.toContain(PASSPHRASE);
    });

    it('names the vault folder when the vault cannot be read', async () => {
      const rig = rigOf(() =>
        Promise.reject(new VaultFailure({ kind: 'vault-unreadable' })),
      );

      const failure = failureOf(
        await prepareRecordingCertificate(rig.deps, CHOICE),
      );

      expect(failure.message).toContain('/data/certificates');
    });

    it('fails with the legacy provider text and the relaunch notice', async () => {
      const rig = rigOf(() => Promise.resolve(unlocked('valid')), {
        loadFailure: { kind: 'legacy-provider-unavailable' },
        hasSpawnFailed: true,
      });

      const failure = failureOf(
        await prepareRecordingCertificate(rig.deps, CHOICE),
      );

      expect(failure.failure).toEqual({ kind: 'legacy-provider-unavailable' });
      expect(failure.message).toContain('FNMT personal');
      expect(failure.message).toContain(NOTICE);
    });

    it('omits the relaunch notice when the relaunch did not fail', async () => {
      const rig = rigOf(() => Promise.resolve(unlocked('valid')), {
        loadFailure: { kind: 'legacy-provider-unavailable' },
      });

      const failure = failureOf(
        await prepareRecordingCertificate(rig.deps, CHOICE),
      );

      expect(failure.message).not.toContain(NOTICE);
    });

    it('rethrows an error that is not a vault failure', async () => {
      const rig = rigOf(() => Promise.reject(new Error('disk on fire')));

      await expect(
        prepareRecordingCertificate(rig.deps, CHOICE),
      ).rejects.toThrow('disk on fire');
    });
  });

  describe('withCertificateAssignment', () => {
    const gotoEvent = (url: string): RecordingEvent => ({
      offsetMs: 0,
      pageId: 'page1',
      kind: 'goto',
      url,
    });

    function captureSink(): {
      readonly sink: RecordingSink;
      readonly saved: Recording[];
    } {
      const saved: Recording[] = [];
      return {
        saved,
        sink: {
          save: (recording) => {
            saved.push(recording);
            return Promise.resolve();
          },
        },
      };
    }

    it('adds the id and the user origins merged with the recorded ones', async () => {
      const { sink, saved } = captureSink();
      const wrapped = withCertificateAssignment(sink, {
        id: 'c1',
        origins: ['https://a.test'],
      });

      await wrapped.save(
        recordingOf([gotoEvent('https://b.test/path')], { startUrl: null }),
      );

      expect(saved[0]?.certificate).toEqual({
        id: 'c1',
        origins: ['https://a.test', 'https://b.test'],
      });
    });

    it('does not repeat an origin the user already entered', async () => {
      const { sink, saved } = captureSink();
      const wrapped = withCertificateAssignment(sink, {
        id: 'c1',
        origins: ['https://example.com'],
      });

      await wrapped.save(recordingOf([gotoEvent('https://example.com/x')]));

      expect(saved[0]?.certificate?.origins).toEqual(['https://example.com']);
    });

    it('leaves the recording untouched when no certificate was chosen', async () => {
      const { sink, saved } = captureSink();
      const wrapped = withCertificateAssignment(sink, null);
      const recording = recordingOf([gotoEvent('https://b.test/')]);

      await wrapped.save(recording);

      expect(saved[0]).toBe(recording);
      expect(saved[0]).not.toHaveProperty('certificate');
    });

    describe('certificate requests', () => {
      const site = (index: number): string =>
        `https://site${String(index)}.test`;
      const sites = (from: number, to: number): string[] =>
        Array.from({ length: to - from }, (_unused, i) => site(from + i));

      it('drops the origins the assignment covers, derived ones included', async () => {
        const { sink, saved } = captureSink();
        const wrapped = withCertificateAssignment(sink, CHOICE);
        await wrapped.save(
          recordingOf([gotoEvent('https://b.test/')], {
            startUrl: null,
            certificateRequests: [
              'https://a.test',
              'https://b.test',
              'https://c.test',
            ],
          }),
        );
        expect(saved[0]?.certificate?.origins).toEqual([
          'https://a.test',
          'https://b.test',
        ]);
        expect(saved[0]?.certificateRequests).toEqual(['https://c.test']);
      });

      it('omits the key when every request is covered', async () => {
        const { sink, saved } = captureSink();
        const wrapped = withCertificateAssignment(sink, CHOICE);
        await wrapped.save(
          recordingOf([], { certificateRequests: ['https://a.test'] }),
        );
        expect(saved[0]).not.toHaveProperty('certificateRequests');
      });

      it('never extends the assignment with requested origins', async () => {
        const { sink, saved } = captureSink();
        const wrapped = withCertificateAssignment(sink, CHOICE);
        await wrapped.save(
          recordingOf([], {
            startUrl: null,
            certificateRequests: ['https://c.test'],
          }),
        );
        expect(saved[0]?.certificate?.origins).toEqual(['https://a.test']);
      });

      it('keeps every request when fewer than 32 survive', async () => {
        const { sink, saved } = captureSink();
        const wrapped = withCertificateAssignment(sink, {
          id: 'c1',
          origins: sites(0, 10),
        });
        await wrapped.save(
          recordingOf([], {
            startUrl: null,
            certificateRequests: sites(0, 40),
          }),
        );
        expect(saved[0]?.certificateRequests).toEqual(sites(10, 40));
      });

      it('removes nothing when no certificate was chosen', async () => {
        const { sink, saved } = captureSink();
        const wrapped = withCertificateAssignment(sink, null);
        const recording = recordingOf([], {
          certificateRequests: ['https://a.test', 'https://c.test'],
        });
        await wrapped.save(recording);
        expect(saved[0]).toBe(recording);
      });

      it('keeps the first 32 of the 64 the run collected when nothing is covered', async () => {
        const { sink, saved } = captureSink();
        const wrapped = withCertificateAssignment(sink, null);
        await wrapped.save(
          recordingOf([], { certificateRequests: sites(0, 64) }),
        );
        expect(saved[0]?.certificateRequests).toEqual(sites(0, 32));
      });

      it('removes covered origins before the cap, so survivors fill it', async () => {
        const { sink, saved } = captureSink();
        const wrapped = withCertificateAssignment(sink, {
          id: 'c1',
          origins: sites(0, 32),
        });
        await wrapped.save(
          recordingOf([], {
            startUrl: null,
            certificateRequests: sites(0, 64),
          }),
        );
        expect(saved[0]?.certificateRequests).toEqual(sites(32, 64));
      });

      it('caps the survivors at 32 after dropping the covered ones', async () => {
        const { sink, saved } = captureSink();
        const wrapped = withCertificateAssignment(sink, {
          id: 'c1',
          origins: sites(0, 5),
        });
        await wrapped.save(
          recordingOf([], {
            startUrl: null,
            certificateRequests: sites(0, 40),
          }),
        );
        expect(saved[0]?.certificateRequests).toEqual(sites(5, 37));
      });
    });

    it('writes no passphrase or certificate bytes', async () => {
      const { sink, saved } = captureSink();
      const wrapped = withCertificateAssignment(sink, CHOICE);

      await wrapped.save(recordingOf([gotoEvent('https://b.test/')]));

      const text = JSON.stringify(saved);
      expect(text).not.toContain(PASSPHRASE);
      expect(text).not.toContain(PFX_BASE64);
      expect(text).not.toContain('FNMT personal');
    });
  });
});
