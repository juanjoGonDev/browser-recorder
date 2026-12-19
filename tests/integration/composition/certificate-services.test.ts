import { describe, expect, it } from 'vitest';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { BUNDLED_CHOICE } from '../../support/browser-fixtures.ts';
import { clickPayload, domSignal } from '../../support/session-signals.ts';
import { createFakeServerTrust } from '../../support/fake-server-trust.ts';
import {
  CERTIFICATE_PASSWORD,
  setup,
  type CertificateKind,
  type Overrides,
} from '../../support/app-services-rig.ts';

const START_URL = 'https://a.test/start';

async function recordWith(
  overrides: Overrides,
  kind: CertificateKind = 'valid',
) {
  const rig = setup(overrides);
  const id = await rig.importCertificate(kind);
  return { ...rig, id };
}

function savedRecording(
  rig: Pick<ReturnType<typeof setup>, 'repository'>,
  slug: string,
): Recording {
  const files = rig.repository.files.get(slug);
  return JSON.parse(files?.recordingJson ?? '{}') as Recording;
}

describe('src/composition/create-app-services.ts recording with a certificate', () => {
  it('launches with the certificate and saves only its id and the merged origins', async () => {
    const { services, launcher, clock, repository, id } = await recordWith({});
    const live = await services.recording.start({
      name: 'Secured',
      startUrl: START_URL,
      browser: BUNDLED_CHOICE,
      certificate: { id, origins: ['https://extra.test'] },
    });
    expect(launcher.launches[0]?.clientCertificate).toMatchObject({
      label: 'valid cert',
      pfxBase64: 'pfx-valid',
      passphrase: CERTIFICATE_PASSWORD,
      origins: ['https://extra.test'],
      extraCaCertificates: [],
    });
    clock.advance(500);
    launcher.sessions[0]?.emit(domSignal(clock.now(), clickPayload()));
    await live.stop();
    expect(savedRecording({ repository }, 'secured').certificate).toEqual({
      id,
      origins: ['https://extra.test', 'https://a.test'],
    });
    const onDisk = JSON.stringify([...repository.files.values()]);
    expect(onDisk).not.toContain(CERTIFICATE_PASSWORD);
    expect(onDisk).not.toContain('pfx-valid');
  });

  it('adds the expiring-soon warning to the live recording and still starts', async () => {
    const { services, launcher, id } = await recordWith({}, 'soon');
    const live = await services.recording.start({
      name: 'Soon',
      startUrl: START_URL,
      browser: BUNDLED_CHOICE,
      certificate: { id, origins: ['https://a.test'] },
    });
    expect(launcher.launches).toHaveLength(1);
    expect(live.warnings).toEqual([
      'The certificate "soon cert" expires in 10 days.',
    ]);
  });

  it("keeps today's launch and sink when no certificate is chosen", async () => {
    const { services, launcher, repository } = setup({});
    const live = await services.recording.start({
      name: 'Plain',
      startUrl: START_URL,
      browser: BUNDLED_CHOICE,
      certificate: null,
    });
    expect('clientCertificate' in (launcher.launches[0] ?? {})).toBe(false);
    await live.stop();
    expect(savedRecording({ repository }, 'plain').certificate).toBeUndefined();
  });

  it('refuses while DEBUG is set: no launch, no draft, nothing unlocked', async () => {
    const { services, launcher, repository, vaultRig, id } = await recordWith({
      environment: { DEBUG: 'pw:channel' },
    });
    const loadsBefore = vaultRig.keyStore.loadCalls();
    await expect(
      services.recording.start({
        name: 'Refused',
        startUrl: START_URL,
        browser: BUNDLED_CHOICE,
        certificate: { id, origins: ['https://a.test'] },
      }),
    ).rejects.toThrow('refused while DEBUG is set');
    expect(launcher.launches).toEqual([]);
    expect([...repository.files.keys()]).toEqual([]);
    expect(vaultRig.keyStore.loadCalls()).toBe(loadsBefore);
  });

  it('refuses an expired certificate before any browser launches', async () => {
    const { services, launcher, repository, id } = await recordWith(
      {},
      'expired',
    );
    await expect(
      services.recording.start({
        name: 'Old',
        startUrl: START_URL,
        browser: BUNDLED_CHOICE,
        certificate: { id, origins: ['https://a.test'] },
      }),
    ).rejects.toThrow('expired on 2026-01-01');
    expect(launcher.launches).toEqual([]);
    expect([...repository.files.keys()]).toEqual([]);
  });

  it('refuses a certificate the vault no longer holds', async () => {
    const { services, launcher } = setup({});
    await expect(
      services.recording.start({
        name: 'Gone',
        startUrl: START_URL,
        browser: BUNDLED_CHOICE,
        certificate: { id: 'nope', origins: ['https://a.test'] },
      }),
    ).rejects.toThrow('no longer in the vault');
    expect(launcher.launches).toEqual([]);
  });
});

describe('src/composition/create-app-services.ts library and replay with a certificate', () => {
  async function assigned(kind: CertificateKind = 'valid') {
    const rig = await recordWith({ isHeadless: true }, kind);
    const live = await rig.services.recording.start({
      name: 'Demo',
      startUrl: START_URL,
      browser: BUNDLED_CHOICE,
    });
    await live.stop();
    return rig;
  }

  it('joins the library row with the certificate label and status', async () => {
    const rig = await assigned();
    await rig.services.library.assignCertificate('demo', {
      id: rig.id,
      origins: ['https://a.test'],
    });
    const [entry] = await rig.services.library.list();
    expect(entry).toMatchObject({
      kind: 'valid',
      certificate: {
        id: rig.id,
        label: 'valid cert',
        status: 'valid',
        origins: ['https://a.test'],
      },
    });
  });

  it('marks the row unknown when the vault cannot be read', async () => {
    const rig = await assigned();
    await rig.services.library.assignCertificate('demo', {
      id: rig.id,
      origins: ['https://a.test'],
    });
    rig.vaultRig.file.overwrite('not a vault');
    const [entry] = await rig.services.library.list();
    expect(entry).toMatchObject({
      certificate: { status: 'unknown', label: null },
    });
  });

  it('counts and lists certificates through the TUI port', async () => {
    const rig = await assigned();
    await rig.services.library.assignCertificate('demo', {
      id: rig.id,
      origins: ['https://a.test'],
    });
    expect(await rig.services.certificates.countAssigned(rig.id)).toBe(1);
    expect(await rig.services.certificates.list()).toHaveLength(1);
    expect(await rig.services.library.suggestedOrigins('demo')).toEqual([
      'https://a.test',
    ]);
  });

  it('hands the certificate to the replay over stdin, never argv or env', async () => {
    const rig = await assigned();
    await rig.services.library.assignCertificate('demo', {
      id: rig.id,
      origins: ['https://a.test'],
    });
    await rig.services.replay.start('demo', RECORDED_TIMING);
    const child = rig.spawner.children[0];
    const request = JSON.stringify(child.request);
    expect(request).not.toContain(CERTIFICATE_PASSWORD);
    expect(request).not.toContain('pfx-valid');
    expect(child.stdin.join('')).toContain(CERTIFICATE_PASSWORD);
  });

  describe('server chain completion', () => {
    async function assignedWith(result: readonly string[]) {
      const serverTrust = createFakeServerTrust({ result });
      const rig = await recordWith({ isHeadless: true, serverTrust });
      const live = await rig.services.recording.start({
        name: 'Demo',
        startUrl: START_URL,
        browser: BUNDLED_CHOICE,
      });
      await live.stop();
      serverTrust.completeCalls.length = 0;
      return { ...rig, serverTrust };
    }

    it('completes the assigned origins and hands the PEMs over stdin', async () => {
      const rig = await assignedWith(['PEM-ONE', 'PEM-TWO']);
      await rig.services.library.assignCertificate('demo', {
        id: rig.id,
        origins: ['https://a.test', 'https://b.test'],
      });
      await rig.services.replay.start('demo', RECORDED_TIMING);
      expect(rig.serverTrust.completeCalls).toEqual([
        ['https://a.test', 'https://b.test'],
      ]);
      const line = JSON.parse(rig.spawner.children[0].stdin[0] ?? '{}') as {
        certificate: { extraCaCertificates: string[] };
      };
      expect(line.certificate.extraCaCertificates).toEqual([
        'PEM-ONE',
        'PEM-TWO',
      ]);
    });

    it('spawns with the same argv and env whatever the completion found', async () => {
      const spawnOf = async (result: readonly string[]) => {
        const rig = await assignedWith(result);
        await rig.services.library.assignCertificate('demo', {
          id: rig.id,
          origins: ['https://a.test'],
        });
        await rig.services.replay.start('demo', RECORDED_TIMING);
        return rig.spawner.children[0].request;
      };
      expect(await spawnOf(['PEM-ONE'])).toEqual(await spawnOf([]));
    });

    it('never completes for a recording without a certificate', async () => {
      const rig = await assignedWith(['PEM-ONE']);
      await rig.services.replay.start('demo', RECORDED_TIMING);
      expect(rig.serverTrust.completeCalls).toEqual([]);
    });
  });

  it('refuses a replay whose certificate expired, before anything spawns', async () => {
    const rig = await assigned();
    const expired = await rig.importCertificate('expired');
    const files = rig.repository.files.get('demo');
    const recording = JSON.parse(files?.recordingJson ?? '{}') as Recording;
    rig.repository.files.set('demo', {
      scriptMjs: files?.scriptMjs ?? '',
      recordingJson: JSON.stringify({
        ...recording,
        certificate: { id: expired, origins: ['https://a.test'] },
      }),
    });
    await expect(
      rig.services.replay.start('demo', RECORDED_TIMING),
    ).rejects.toThrow('expired on 2026-01-01');
    expect(rig.spawner.children).toEqual([]);
  });
});
