import { describe, expect, it, vi } from 'vitest';
import type { CertificateVault } from '../../../src/certificate-vault/application/certificate-vault.ts';
import { createCertificateServices } from '../../../src/composition/certificate-app-services.ts';
import { createLibraryService } from '../../../src/script-library/application/library-service.ts';
import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { okInspection } from '../../support/certificate-vault-builders.ts';
import { createVaultRig } from '../../support/certificate-vault-rig.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { MemoryRecordingRepository } from '../../support/memory-recording-repository.ts';

const PASSWORD = 'hunter2-secret';
const NOW = new Date('2026-12-03T10:00:00.000Z');
const FAILURE_MEMORY_MS = 30_000;
const SITE_EVENTS = [
  { kind: 'goto', offsetMs: 0, pageId: 'page1', url: 'https://a.test/x' },
  { kind: 'goto', offsetMs: 10, pageId: 'page1', url: 'https://b.test/y' },
] as const;

function setup() {
  const rig = createVaultRig({
    files: { '/work.p12': 'pfx-work', '/old.p12': 'pfx-old' },
    inspections: {
      'pfx-work': okInspection(),
      'pfx-old': okInspection({
        fingerprint256: 'OLD',
        validTo: '2026-01-01T00:00:00.000Z',
      }),
    },
  });
  const repository = new MemoryRecordingRepository();
  const library = createLibraryService({
    repository,
    renderScript: generateScript,
    now: () => NOW,
  });
  const clock = { value: 0 };
  const list = vi.spyOn(rig.vault, 'list');
  const servicesOver = (vault: CertificateVault) =>
    createCertificateServices({
      vault,
      library,
      platform: 'linux',
      vaultFolder: '/data/certificates',
      now: () => clock.value,
    });
  const services = servicesOver(rig.vault);
  const addRecording = (slug: string, overrides: Partial<Recording> = {}) => {
    repository.files.set(slug, {
      recordingJson: JSON.stringify(
        recordingOf([...SITE_EVENTS], {
          slug,
          name: `Rec ${slug}`,
          ...overrides,
        }),
      ),
      scriptMjs: '',
    });
  };
  const importCert = async (path: string, label: string) => {
    const pending = await services.certificates.inspectImport({
      path,
      password: PASSWORD,
    });
    return services.certificates.commitImport(pending.token, label);
  };
  return {
    rig,
    repository,
    services,
    servicesOver,
    clock,
    list,
    addRecording,
    importCert,
  };
}

describe('src/composition/certificate-app-services.ts certificates', () => {
  it('lists nothing before the first import and never asks the keystore', async () => {
    const { rig, services } = setup();
    expect(await services.certificates.list()).toEqual([]);
    expect(rig.keyStore.loadCalls()).toBe(0);
  });

  it('imports in two steps and lists the entry without any secret', async () => {
    const { services, importCert } = setup();
    const pending = await services.certificates.inspectImport({
      path: '/work.p12',
      password: PASSWORD,
    });
    expect(pending.suggestedLabel).toBe('ANA GARCIA LOPEZ');
    expect(pending.preview.status).toBe('valid');
    const view = await importCert('/old.p12', 'Old cert');
    expect(view).toMatchObject({ label: 'Old cert', status: 'expired' });
    const listed = JSON.stringify(await services.certificates.list());
    expect(listed).not.toContain(PASSWORD);
    expect(listed).not.toContain('pfx-');
  });

  it('turns a vault failure into its secret-free text', async () => {
    const { services } = setup();
    await expect(
      services.certificates.inspectImport({
        path: '/missing.p12',
        password: 'x',
      }),
    ).rejects.toThrow('No file at /missing.p12.');
    await expect(
      services.certificates.inspectImport({ path: '/work.p12', password: 'x' }),
    ).resolves.toHaveProperty('token');
  });

  it('shows the label collision on step 2 and keeps the pending import', async () => {
    const { services, importCert } = setup();
    await importCert('/old.p12', 'Taken');
    const pending = await services.certificates.inspectImport({
      path: '/work.p12',
      password: PASSWORD,
    });
    await expect(
      services.certificates.commitImport(pending.token, 'taken'),
    ).rejects.toThrow('A certificate named "taken" already exists.');
    await expect(
      services.certificates.commitImport(pending.token, 'Fresh'),
    ).resolves.toMatchObject({ label: 'Fresh' });
  });

  it('discards a pending import so its token no longer commits', async () => {
    const { services } = setup();
    const pending = await services.certificates.inspectImport({
      path: '/work.p12',
      password: PASSWORD,
    });
    services.certificates.discardImport(pending.token);
    await expect(
      services.certificates.commitImport(pending.token, 'Gone'),
    ).rejects.toThrow();
  });

  it('renames and removes, and reports a missing id in plain words', async () => {
    const { services, importCert } = setup();
    const view = await importCert('/work.p12', 'First');
    expect(await services.certificates.rename(view.id, 'Second')).toMatchObject(
      {
        label: 'Second',
      },
    );
    await services.certificates.remove(view.id);
    expect(await services.certificates.list()).toEqual([]);
    await expect(services.certificates.remove(view.id)).rejects.toThrow(
      'is no longer in the vault',
    );
  });

  it('judges a label shape without the vault', () => {
    const { services } = setup();
    expect(services.certificates.validateLabel('Work')).toBeNull();
    expect(services.certificates.validateLabel('   ')).toBe(
      'Enter a label of 1 to 60 printable characters.',
    );
  });

  it('counts only valid recordings that use the certificate', async () => {
    const { services, repository, addRecording } = setup();
    addRecording('one', {
      certificate: { id: 'c1', origins: ['https://a.test'] },
    });
    addRecording('two', {
      certificate: { id: 'c1', origins: ['https://a.test'] },
    });
    addRecording('three', {
      certificate: { id: 'c2', origins: ['https://a.test'] },
    });
    repository.files.set('broken', {
      recordingJson: '{"nope":1}',
      scriptMjs: '',
    });
    expect(await services.certificates.countAssigned('c1')).toBe(2);
    expect(await services.certificates.countAssigned('c9')).toBe(0);
  });
});

describe('src/composition/certificate-app-services.ts library', () => {
  it('suggests the https origins the recording visits', async () => {
    const { services, addRecording } = setup();
    addRecording('demo');
    expect(await services.suggestedOrigins('demo')).toEqual([
      'https://example.com',
      'https://a.test',
      'https://b.test',
    ]);
  });

  it('suggests the requested origins before the visited ones without an assignment', async () => {
    const { services, addRecording } = setup();
    addRecording('demo', {
      certificateRequests: ['https://c.test', 'https://a.test'],
    });
    expect(await services.suggestedOrigins('demo')).toEqual([
      'https://c.test',
      'https://a.test',
      'https://example.com',
      'https://b.test',
    ]);
  });

  it('suggests the stored origins, then the requested ones, with an assignment', async () => {
    const { services, addRecording } = setup();
    addRecording('demo', {
      certificate: { id: 'c1', origins: ['https://a.test'] },
      certificateRequests: ['https://c.test', 'https://a.test'],
    });
    expect(await services.suggestedOrigins('demo')).toEqual([
      'https://a.test',
      'https://c.test',
    ]);
  });

  it('assigns a vault certificate, normalising the origins, and unassigns with null', async () => {
    const { services, repository, addRecording, importCert } = setup();
    addRecording('demo');
    const view = await importCert('/work.p12', 'Work');
    await services.assignCertificate('demo', {
      id: view.id,
      origins: ['https://A.test:443/path'],
    });
    const saved = JSON.parse(
      repository.files.get('demo')?.recordingJson ?? '',
    ) as Recording;
    expect(saved.certificate).toEqual({
      id: view.id,
      origins: ['https://a.test'],
    });
    await services.assignCertificate('demo', null);
    const cleared = JSON.parse(
      repository.files.get('demo')?.recordingJson ?? '',
    ) as Recording;
    expect(cleared.certificate).toBeUndefined();
  });

  it('refuses an id the vault does not hold and writes nothing', async () => {
    const { services, repository, addRecording } = setup();
    addRecording('demo');
    const before = repository.files.get('demo')?.recordingJson;
    await expect(
      services.assignCertificate('demo', {
        id: 'nope',
        origins: ['https://a.test'],
      }),
    ).rejects.toThrow(
      'The certificate assigned to "Rec demo" is no longer in the vault.',
    );
    expect(repository.files.get('demo')?.recordingJson).toBe(before);
  });

  it('refuses an expired certificate and writes nothing', async () => {
    const { services, repository, addRecording, importCert } = setup();
    addRecording('demo');
    const old = await importCert('/old.p12', 'Old');
    const before = repository.files.get('demo')?.recordingJson;
    await expect(
      services.assignCertificate('demo', {
        id: old.id,
        origins: ['https://a.test'],
      }),
    ).rejects.toThrow('The certificate "Old" expired on 2026-01-01.');
    expect(repository.files.get('demo')?.recordingJson).toBe(before);
  });
});

describe('src/composition/certificate-app-services.ts library join', () => {
  const assigned = (id: string) => ({
    certificate: { id, origins: ['https://a.test'] },
  });

  it('skips the vault when no row is assigned', async () => {
    const { services, addRecording, list } = setup();
    addRecording('plain');
    const rows = await services.joinCertificates([
      { kind: 'valid', summary: summaryOf('plain') },
    ]);
    expect(rows.size).toBe(0);
    expect(list).not.toHaveBeenCalled();
  });

  it('reads the vault once per load and joins label and status', async () => {
    const { services, addRecording, importCert, list } = setup();
    addRecording('a', assigned('x'));
    const view = await importCert('/work.p12', 'Work');
    list.mockClear();
    const rows = await services.joinCertificates([
      { kind: 'valid', summary: summaryOf('a', view.id) },
      { kind: 'valid', summary: summaryOf('b', view.id) },
      { kind: 'valid', summary: summaryOf('c', 'gone') },
      { kind: 'invalid', slug: 'bad', reason: 'x' },
    ]);
    expect(list).toHaveBeenCalledTimes(1);
    expect(rows.get('a')).toMatchObject({
      id: view.id,
      label: 'Work',
      status: 'valid',
      origins: ['https://a.test'],
    });
    expect(rows.get('c')).toMatchObject({
      label: null,
      status: 'missing',
      daysLeft: null,
    });
    expect(rows.has('bad')).toBe(false);
  });

  it('remembers a vault failure for 30 seconds and then tries again', async () => {
    const { rig, servicesOver, clock, importCert } = setup();
    const view = await importCert('/work.p12', 'Work');
    // The importing vault caches its key: a fresh instance asks the keystore.
    const { joinCertificates } = servicesOver(rig.build());
    const listings = [
      { kind: 'valid', summary: summaryOf('a', view.id) },
    ] as const;
    rig.keyStore.failWith({ kind: 'keystore-unavailable', reason: 'locked' });
    expect((await joinCertificates(listings)).get('a')).toMatchObject({
      status: 'unknown',
      label: null,
    });
    const loadsAfterFailure = rig.keyStore.loadCalls();
    clock.value += FAILURE_MEMORY_MS - 1;
    expect((await joinCertificates(listings)).get('a')?.status).toBe('unknown');
    expect(rig.keyStore.loadCalls()).toBe(loadsAfterFailure);
    rig.keyStore.failWith(null);
    clock.value += 1;
    expect((await joinCertificates(listings)).get('a')?.status).toBe('valid');
  });
});

function summaryOf(slug: string, certificateId?: string) {
  return {
    slug,
    name: slug,
    startUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    durationMs: 0,
    stepCount: 0,
    browser: { browserId: 'bundled', mode: 'ephemeral' } as never,
    ...(certificateId === undefined
      ? {}
      : { certificateId, certificateOrigins: ['https://a.test'] }),
  };
}
