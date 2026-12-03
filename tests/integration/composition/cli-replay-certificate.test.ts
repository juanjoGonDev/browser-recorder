import { describe, expect, it, vi } from 'vitest';

import { createProfileStore } from '../../../src/browser-profiles/application/profile-store.ts';
import { createProfileLayout } from '../../../src/browser-profiles/domain/profile-layout.ts';
import { tokenizeArgv } from '../../../src/cli/adapters/tokenize-argv.ts';
import { runCli } from '../../../src/cli/application/run-cli.ts';
import { createLaunchPlanner } from '../../../src/composition/browser-launch-plan.ts';
import { createClientCertificateSource } from '../../../src/composition/client-certificate-launch.ts';
import { createReplayCommandServices } from '../../../src/composition/create-replay-command-services.ts';
import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import { createLibraryService } from '../../../src/script-library/application/library-service.ts';
import type { VaultFailureDetail } from '../../../src/certificate-vault/domain/vault-errors.ts';
import {
  BRAVE_INSTALLED,
  BUNDLED_INSTALLED,
  createFakeCatalog,
  createFakeInstallation,
  createFakeSpawner,
} from '../../support/composition-fakes.ts';
import {
  createFakeOutput,
  createFakeSignals,
} from '../../support/cli-fakes.ts';
import { okInspection } from '../../support/certificate-vault-builders.ts';
import { createVaultRig } from '../../support/certificate-vault-rig.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import {
  MemoryProfileFileSystem,
  fakeProcesses,
} from '../../support/memory-profile-file-system.ts';
import { MemoryRecordingRepository } from '../../support/memory-recording-repository.ts';

const PASSWORD = 'hunter2-secret';
const VAULT_FOLDER = '/home/me/.browser-recorder/vault';
const APP_ROOT = '/data/browser-recorder';
const EVENTS = [
  { kind: 'goto', offsetMs: 0, pageId: 'page1', url: 'https://example.com/' },
] as const;

interface SetupOptions {
  readonly validTo: string;
  readonly isAssigned?: boolean;
  readonly loadFailure?: VaultFailureDetail | null;
}

async function setup(options: SetupOptions) {
  const rig = createVaultRig({
    files: { '/work.p12': 'pfx-work' },
    inspections: {
      'pfx-work': okInspection({ validTo: options.validTo }),
    },
  });
  const pending = await rig.vault.prepareImport({
    path: '/work.p12',
    password: PASSWORD,
  });
  const imported = await rig.vault.commitImport(pending.token, 'Work cert');
  const secrets = await rig.vault.unlockForUse(imported.id);
  const repository = new MemoryRecordingRepository();
  const assignment = { id: imported.id, origins: ['https://example.com'] };
  repository.files.set('demo', {
    recordingJson: JSON.stringify(
      recordingOf([...EVENTS], {
        slug: 'demo',
        name: 'Demo',
        ...(options.isAssigned === false ? {} : { certificate: assignment }),
      }),
    ),
    scriptMjs: '',
  });
  const spawner = createFakeSpawner();
  const platform = 'linux';
  const services = createReplayCommandServices({
    library: createLibraryService({
      repository,
      renderScript: generateScript,
      now: () => new Date('2026-03-04T05:06:07.000Z'),
    }),
    planner: createLaunchPlanner({
      catalog: createFakeCatalog([BRAVE_INSTALLED, BUNDLED_INSTALLED]),
      profiles: createProfileStore({
        fs: new MemoryProfileFileSystem(),
        platform,
        processes: fakeProcesses('box', []),
        layout: createProfileLayout(platform, APP_ROOT),
        sleep: () => Promise.resolve(),
      }),
      platform,
    }),
    installation: createFakeInstallation({ isInstalled: true }),
    replay: {
      spawner,
      nodePath: '/usr/bin/node',
      cancelGraceMs: 3000,
      cwd: '/app',
      scriptPathOf: (slug) => repository.scriptPath(slug),
      parentEnv: {},
    },
    certificates: createClientCertificateSource({
      // A second instance: the importing one caches the key it just created.
      vault: rig.build(),
      loadCheck: { check: () => options.loadFailure ?? null },
      platform,
      vaultFolder: VAULT_FOLDER,
    }),
    now: () => 1000,
  });
  return { rig, services, spawner, secrets, repository };
}

type Rig = Awaited<ReturnType<typeof setup>>;

function run(services: Rig['services'], argv: string[]) {
  const output = createFakeOutput();
  const exited = runCli(argv, {
    tokenizer: { tokenize: tokenizeArgv },
    output,
    signals: createFakeSignals(),
    version: '0.0.0',
    createServices: () => services,
  });
  return { output, exited };
}

async function replayToSuccess(rig: Rig) {
  const { output, exited } = run(rig.services, [
    'replay',
    'demo',
    '--headless',
  ]);
  await vi.waitFor(() => {
    expect(rig.spawner.children).toHaveLength(1);
  });
  const child = rig.spawner.children[0];
  child.stdout('::step 0 5\n::done 9\n');
  child.exit(0);
  return { output, exitCode: await exited };
}

async function replayToRefusal(rig: Rig) {
  const { output, exited } = run(rig.services, [
    'replay',
    'demo',
    '--headless',
  ]);
  return { output, exitCode: await exited };
}

const secretsIn = (rig: Rig): string[] => [
  rig.secrets.passphrase,
  rig.secrets.pfxBase64,
];

const EXPIRED = '2026-11-30T00:00:00.000Z';
const VALID = '2027-06-01T00:00:00.000Z';
const SOON = '2026-12-13T00:00:00.000Z';

describe('browser-recorder replay with a client certificate', () => {
  it('refuses an expired certificate with one stderr line and no child', async () => {
    const rig = await setup({ validTo: EXPIRED });
    const { output, exitCode } = await replayToRefusal(rig);
    expect(exitCode).toBe(1);
    expect(output.stdout()).toBe('');
    expect(output.stderr().trimEnd().split('\n')).toHaveLength(1);
    expect(output.stderr()).toContain('"Work cert" expired on 2026-11-30');
    expect(rig.spawner.children).toHaveLength(0);
  });

  it('suggests assigning another certificate when the assigned one was deleted', async () => {
    const rig = await setup({ validTo: VALID });
    await rig.rig.vault.remove(rig.secrets.summary.id);
    const { output, exitCode } = await replayToRefusal(rig);
    expect(exitCode).toBe(1);
    expect(output.stdout()).toBe('');
    expect(output.stderr()).toContain('is no longer in the vault');
    expect(output.stderr()).toContain('Assign one with c');
    expect(rig.spawner.children).toHaveLength(0);
  });

  it('names the vault folder when the vault cannot be read', async () => {
    const rig = await setup({ validTo: VALID });
    rig.rig.file.overwrite('{"tampered":true}');
    const { output, exitCode } = await replayToRefusal(rig);
    expect(exitCode).toBe(1);
    expect(output.stderr()).toContain(`Delete ${VAULT_FOLDER}`);
    expect(output.stderr().trimEnd().split('\n')).toHaveLength(1);
    expect(rig.spawner.children).toHaveLength(0);
  });

  it('gives the platform keystore reason when the keystore is unusable', async () => {
    const rig = await setup({ validTo: VALID });
    rig.rig.keyStore.failWith({
      kind: 'keystore-unavailable',
      reason: 'failed',
    });
    const { output, exitCode } = await replayToRefusal(rig);
    expect(exitCode).toBe(1);
    expect(output.stderr()).toContain('Secret Service');
    expect(rig.spawner.children).toHaveLength(0);
  });

  it('reports a missing OpenSSL legacy provider without any relaunch notice', async () => {
    const rig = await setup({
      validTo: VALID,
      loadFailure: { kind: 'legacy-provider-unavailable' },
    });
    const { output, exitCode } = await replayToRefusal(rig);
    expect(exitCode).toBe(1);
    expect(output.stderr()).toContain('legacy provider');
    expect(output.stderr()).not.toMatch(/relaunch/iu);
    expect(rig.spawner.children).toHaveLength(0);
  });

  it('keeps every secret out of stdout and stderr on each failure', async () => {
    const rig = await setup({ validTo: EXPIRED });
    const { output } = await replayToRefusal(rig);
    for (const secret of secretsIn(rig)) {
      expect(output.stdout()).not.toContain(secret);
      expect(output.stderr()).not.toContain(secret);
    }
    expect(output.stderr()).not.toContain('/work.p12');
  });

  it('replays with the usual output and an empty stderr for a valid certificate', async () => {
    const rig = await setup({ validTo: VALID });
    const { output, exitCode } = await replayToSuccess(rig);
    expect(exitCode).toBe(0);
    expect(output.stderr()).toBe('');
    expect(output.stdout()).toMatch(/1\/1/u);
    expect(output.stdout()).toMatch(/Demo replayed in/u);
    expect(rig.spawner.children).toHaveLength(1);
  });

  it('prints exactly one warning with the label and the days left when it expires soon', async () => {
    const rig = await setup({ validTo: SOON });
    const { output, exitCode } = await replayToSuccess(rig);
    expect(exitCode).toBe(0);
    expect(output.stderr()).toBe(
      '! The certificate "Work cert" expires in 10 days.\n',
    );
    expect(output.stdout()).not.toContain('expires');
  });

  it('hands the certificate over on stdin of the one replay child only', async () => {
    const rig = await setup({ validTo: VALID });
    await replayToSuccess(rig);
    const request = JSON.stringify(rig.spawner.children[0]?.request);
    for (const secret of secretsIn(rig)) {
      expect(request).not.toContain(secret);
    }
    expect(rig.spawner.children[0]?.stdin[0]).toContain(rig.secrets.passphrase);
  });

  it('keeps an unassigned recording exactly as before without opening the vault', async () => {
    const rig = await setup({ validTo: EXPIRED, isAssigned: false });
    rig.rig.keyStore.failWith({
      kind: 'keystore-unavailable',
      reason: 'failed',
    });
    const { output, exitCode } = await replayToSuccess(rig);
    expect(exitCode).toBe(0);
    expect(output.stderr()).toBe('');
    expect(rig.spawner.children[0]?.request.args).toStrictEqual([
      rig.repository.scriptPath('demo'),
    ]);
    expect(rig.spawner.children[0]?.stdin).toStrictEqual([]);
  });

  it('exits 2 with usage on stderr for a certificate subcommand', async () => {
    const rig = await setup({ validTo: VALID });
    const { output, exited } = run(rig.services, ['certificate', 'list']);
    expect(await exited).toBe(2);
    expect(output.stdout()).toBe('');
    expect(output.stderr()).toMatch(/usage/iu);
    expect(rig.spawner.children).toHaveLength(0);
  });
});
