import { createLaunchPlanner } from '../../src/composition/browser-launch-plan.ts';
import { createBrowserViews } from '../../src/composition/browser-views.ts';
import { createAppServices } from '../../src/composition/create-app-services.ts';
import type { AppServicesDeps } from '../../src/composition/create-app-services.ts';
import { createLibraryService } from '../../src/script-library/application/library-service.ts';
import { generateScript } from '../../src/script-generation/domain/generate-script.ts';
import type { RunLogService } from '../../src/replay-run-log/application/run-log-service.ts';
import { createRelaunchNotice } from '../../src/composition/relaunch-tui.ts';
import type {
  LiveRecordingView,
  RecordingUpdateView,
} from '../../src/tui/domain/app-views.ts';
import type { VaultFailureDetail } from '../../src/certificate-vault/domain/vault-errors.ts';
import type { InstalledBrowser } from '../../src/browser-selection/application/browser-catalog.ts';
import {
  BUNDLED_INSTALLED,
  createFakeCatalog,
  createFakeInstallation,
  createFakeLauncher,
  createFakeProfiles,
  createFakeSpawner,
} from './composition-fakes.ts';
import { okInspection } from './certificate-vault-builders.ts';
import { createVaultRig, type VaultRig } from './certificate-vault-rig.ts';
import { createFakeClock } from './fake-clock.ts';
import {
  createFakeServerTrust,
  type FakeServerTrust,
} from './fake-server-trust.ts';
import { MemoryRecordingRepository } from './memory-recording-repository.ts';

export const START_MS = 5000;
export const NOW = new Date('2026-03-04T05:06:07.000Z');
export const NODE_PATH = '/usr/bin/node';
export const PACKAGE_ROOT = '/app';

export interface Overrides {
  readonly installation?: AppServicesDeps['installation'];
  readonly platform?: string;
  readonly isHeadless?: boolean;
  readonly installed?: readonly InstalledBrowser[];
  /** The process environment the DEBUG guard reads. */
  readonly environment?: Readonly<Record<string, string | undefined>>;
  readonly loadFailure?: VaultFailureDetail | null;
  /** Replaces the fake server trust, to choose what chain completion returns. */
  readonly serverTrust?: FakeServerTrust;
  /** Gives the replay a run log, to observe what is written before an exit. */
  readonly runLog?: RunLogService;
}

export type CertificateKind = 'valid' | 'expired' | 'soon';

export const VAULT_FOLDER = '/fixture/app-data/certificates';
export const CERTIFICATE_PASSWORD = 'hunter2-secret';

export const PROFILE_DIR = '/fixture/app-data/profiles/dir';

export interface AppServicesRig {
  readonly services: ReturnType<typeof createAppServices>;
  readonly repository: MemoryRecordingRepository;
  readonly launcher: ReturnType<typeof createFakeLauncher>;
  readonly spawner: ReturnType<typeof createFakeSpawner>;
  readonly clock: ReturnType<typeof createFakeClock>;
  readonly profiles: ReturnType<typeof createFakeProfiles>;
  readonly vaultRig: VaultRig;
  /** The fake that records chain completion and CA list calls. */
  readonly serverTrust: FakeServerTrust;
  /** Imports a fixture certificate and returns its id. */
  readonly importCertificate: (kind: CertificateKind) => Promise<string>;
}

/** Nothing is stored and nothing ever connects. */
const NO_MCP: AppServicesDeps['mcp'] = {
  load: () =>
    Promise.resolve({
      clients: [],
      activity: [],
      connect: { claudeCode: '', json: '' },
    }),
  toggleGrant: () => Promise.resolve(),
  revoke: () => Promise.resolve(),
  forget: () => Promise.resolve(),
  changes: () => Promise.resolve([]),
  restore: () => Promise.resolve(),
};

/**
 * The certificate deps over a memory vault, never the real keystore, plus
 * an MCP screen that never touches app data.
 */
export function certificateDeps(
  vaultRig: VaultRig,
  overrides: Pick<
    Overrides,
    'environment' | 'loadFailure' | 'serverTrust'
  > = {},
): Pick<
  AppServicesDeps,
  'certificates' | 'relaunchNotice' | 'serverTrust' | 'mcp'
> {
  return {
    mcp: NO_MCP,
    serverTrust: overrides.serverTrust ?? createFakeServerTrust(),
    certificates: {
      vault: vaultRig.build(),
      loadCheck: { check: () => overrides.loadFailure ?? null },
      platform: 'linux',
      vaultFolder: VAULT_FOLDER,
      environment: overrides.environment ?? {},
    },
    relaunchNotice: createRelaunchNotice(),
  };
}

export function setup(overrides: Overrides = {}): AppServicesRig {
  const repository = new MemoryRecordingRepository();
  const library = createLibraryService({
    repository,
    renderScript: generateScript,
    now: () => NOW,
  });
  const launcher = createFakeLauncher();
  const spawner = createFakeSpawner();
  const clock = createFakeClock(START_MS);
  const profiles = createFakeProfiles();
  const catalog = createFakeCatalog(overrides.installed ?? [BUNDLED_INSTALLED]);
  const vaultRig = createVaultRig({
    files: {
      '/valid.p12': 'pfx-valid',
      '/expired.p12': 'pfx-expired',
      '/soon.p12': 'pfx-soon',
    },
    inspections: {
      'pfx-valid': okInspection(),
      'pfx-soon': okInspection({
        fingerprint256: 'SOON',
        validTo: '2026-12-13T10:00:00.000Z',
      }),
      'pfx-expired': okInspection({
        fingerprint256: 'OLD',
        validTo: '2026-01-01T00:00:00.000Z',
      }),
    },
  });
  const serverTrust = overrides.serverTrust ?? createFakeServerTrust();
  const services = createAppServices({
    planner: createLaunchPlanner({ catalog, profiles, platform: 'linux' }),
    browserViews: createBrowserViews({
      catalog,
      profiles,
      platform: overrides.platform ?? 'darwin',
      isRunning: () => Promise.resolve(false),
    }),
    sweepStaleSessions: () => profiles.sweepStaleSessions(),
    library,
    launcher,
    clock,
    now: () => NOW,
    installation:
      overrides.installation ?? createFakeInstallation({ isInstalled: true }),
    platform: overrides.platform ?? 'darwin',
    isHeadless: overrides.isHeadless ?? false,
    replay: {
      spawner,
      nodePath: NODE_PATH,
      cancelGraceMs: 3000,
      cwd: PACKAGE_ROOT,
      scriptPathOf: (slug) => repository.scriptPath(slug),
      ...(overrides.runLog === undefined ? {} : { runLog: overrides.runLog }),
    },
    ...certificateDeps(vaultRig, { ...overrides, serverTrust }),
  });
  const importCertificate = async (kind: CertificateKind) => {
    const pending = await vaultRig.vault.prepareImport({
      path: `/${kind}.p12`,
      password: CERTIFICATE_PASSWORD,
    });
    return (await vaultRig.vault.commitImport(pending.token, `${kind} cert`))
      .id;
  };
  return {
    services,
    repository,
    launcher,
    spawner,
    clock,
    profiles,
    vaultRig,
    serverTrust,
    importCertificate,
  };
}

export function collect(live: LiveRecordingView): RecordingUpdateView[] {
  const updates: RecordingUpdateView[] = [];
  live.subscribe((update) => updates.push(update));
  return updates;
}
