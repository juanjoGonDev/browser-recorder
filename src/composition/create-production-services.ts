import type { RecorderTools } from '../mcp-server/application/ports/recorder-tools.ts';
import type { Recording } from '../shared/domain/recording.ts';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { nodeProcessProbe } from '../browser-profiles/adapters/node-process-probe.ts';
import { nodeProfileFileSystem } from '../browser-profiles/adapters/node-profile-file-system.ts';
import { createProfileStore } from '../browser-profiles/application/profile-store.ts';
import { createProfileLayout } from '../browser-profiles/domain/profile-layout.ts';
import { createNodeFileProbe } from '../browser-selection/adapters/node-file-probe.ts';
import { createBrowserCatalog } from '../browser-selection/application/browser-catalog.ts';
import { createPatchrightBrowserInstallation } from '../environment-setup/adapters/patchright-browser-installation.ts';
import { resolvePatchrightCli } from '../environment-setup/adapters/resolve-patchright-cli.ts';
import { createPerformanceClock } from '../recording-capture/adapters/performance-clock.ts';
import { createPatchrightBrowserLauncher } from '../recording-capture/adapters/patchright-browser-launcher.ts';
import type { MasterKeyStore } from '../certificate-vault/application/ports/master-key-store.ts';
import type { ProcessSpawner } from '../replay/application/ports/process-spawner.ts';
import type { BrowserLauncher } from '../recording-capture/application/ports/browser-launcher.ts';
import { nodeProcessSpawner } from '../replay/adapters/node-process-spawner.ts';
import { withScriptCheck } from '../replay/adapters/script-checking-spawner.ts';
import { createNodeRunLogStore } from '../replay-run-log/adapters/node-run-log-store.ts';
import { createRunLogService } from '../replay-run-log/application/run-log-service.ts';
import { atomicWriteFile } from '../script-library/adapters/atomic-write-file.ts';
import { createFileSystemRecordingRepository } from '../script-library/adapters/file-system-recording-repository.ts';
import type { RecordingRepository } from '../script-library/application/ports/recording-repository.ts';
import { createLibraryService } from '../script-library/application/library-service.ts';
import { generateScript } from '../script-generation/domain/generate-script.ts';
import type { ReplayCommandServices } from '../cli/application/ports/replay-command-services.ts';
import { createLaunchPlanner } from './browser-launch-plan.ts';
import { createBrowserViews } from './browser-views.ts';
import {
  createCertificateWiring,
  type CertificateWiring,
} from './certificate-vault-wiring.ts';
import { createClientCertificateSource } from './client-certificate-launch.ts';
import { createServerTrust, type ServerTrust } from './server-trust-wiring.ts';
import { legacyProviderArgs } from '../shared/domain/openssl-legacy-provider.ts';
import { createRelaunchNotice, type RelaunchNotice } from './relaunch-tui.ts';
import { createAppServices } from './create-app-services.ts';
import { launchInspection } from './inspect-launch.ts';
import { launchReplay, replayDay } from './launch-replay.ts';
import {
  abortableSpawner,
  createMcpRecorderTools,
} from './mcp-recorder-tools.ts';
import {
  createProductionEdits,
  createProductionMcpEditor,
} from './mcp-editing.ts';
import { createNodeScriptFiles } from './node-script-files.ts';
import {
  createMcpAppServices,
  runMcpServer,
  type McpServerDeps,
} from './mcp-wiring.ts';
import { createReplayCommandServices } from './create-replay-command-services.ts';
import { pathRootsFor } from './path-roots.ts';
import { createRunningCheck, sleep } from './profile-runtime.ts';
import type {
  AppServicesDeps,
  ComposedServices,
} from './create-app-services.ts';
import { resolveAppPaths } from './resolve-paths.ts';
import type { AppPaths } from './resolve-paths.ts';

/** How long a replay gets to honour `abort` before it is killed. */
const CANCEL_GRACE_MS = 3000;

export interface ProductionOptions {
  readonly paths: AppPaths;
  readonly isHeadless: boolean;
  /** Replaces the Patchright launcher, for tests that need the page. */
  readonly launcher?: BrowserLauncher;
  /** Replaces the OS keystore, so tests never touch the real one. */
  readonly keyStore?: MasterKeyStore;
  /** Replaces the replay child spawner, so tests never run a real script. */
  readonly spawner?: ProcessSpawner;
  /** Set by the TUI after a failed legacy-provider relaunch. */
  readonly relaunchNotice?: RelaunchNotice;
  /** Replaces chain completion, so tests control what the network would add. */
  readonly serverTrust?: ServerTrust;
}

/** The app's paths, found from one of its own modules and the installed deps. */
export function resolveProductionPaths(moduleUrl: string): AppPaths {
  const nodeRequire = createRequire(moduleUrl);
  return resolveAppPaths(moduleUrl, {
    readText: (file) => readFileSync(file, 'utf8'),
    exists: existsSync,
    platform: process.platform,
    environment: process.env,
    homeDirectory: homedir(),
    resolveCli: () =>
      resolvePatchrightCli({
        resolve: (id) => nodeRequire.resolve(id),
        readText: (file) => readFileSync(file, 'utf8'),
        exists: existsSync,
      }),
  });
}

type BrowserFeatures = Pick<
  AppServicesDeps,
  'planner' | 'browserViews' | 'sweepStaleSessions'
>;

/** Browser detection and profiles, the two features only composition joins. */
function createBrowserFeatures(
  paths: AppPaths,
  installation: AppServicesDeps['installation'],
): BrowserFeatures {
  const { platform } = process;
  const profiles = createProfileStore({
    fs: nodeProfileFileSystem,
    processes: nodeProcessProbe,
    platform,
    layout: createProfileLayout(platform, paths.appDataRoot),
    sleep,
  });
  const catalog = createBrowserCatalog({
    probe: createNodeFileProbe(platform),
    platform,
    roots: pathRootsFor(process.env, homedir()),
    isBundledInstalled: () => installation.isInstalled(),
  });
  return {
    planner: createLaunchPlanner({ catalog, profiles, platform }),
    browserViews: createBrowserViews({
      catalog,
      profiles,
      platform,
      isRunning: createRunningCheck(platform),
    }),
    sweepStaleSessions: () => profiles.sweepStaleSessions(),
  };
}

function createProductionCertificates(
  options: ProductionOptions,
): CertificateWiring {
  return createCertificateWiring({
    platform: process.platform,
    appDataRoot: options.paths.appDataRoot,
    home: homedir(),
    environment: process.env,
    ...(options.keyStore === undefined ? {} : { keyStore: options.keyStore }),
  });
}

function createReplayDeps(
  options: ProductionOptions,
  repository: Pick<RecordingRepository, 'scriptPath' | 'runsPath'>,
): AppServicesDeps['replay'] {
  const { paths } = options;
  return {
    spawner: options.spawner ?? withScriptCheck(nodeProcessSpawner, existsSync),
    nodePath: process.execPath,
    cancelGraceMs: CANCEL_GRACE_MS,
    cwd: paths.packageRoot,
    scriptPathOf: (slug) => repository.scriptPath(slug),
    parentEnv: process.env,
    legacyProviderArgs: legacyProviderArgs(process.versions.openssl),
    runLog: createRunLogService({
      store: createNodeRunLogStore({
        runsPathOf: (slug) => repository.runsPath(slug),
        atomicWrite: atomicWriteFile,
      }),
      now: () => new Date(),
    }),
  };
}

function createProductionMcpScreen(paths: AppPaths): AppServicesDeps['mcp'] {
  return createMcpAppServices({
    appDataRoot: paths.appDataRoot,
    connect: {
      platform: process.platform,
      nodePath: process.execPath,
      // The published bin: what a client runs, whatever started the TUI.
      entryPath: join(paths.packageRoot, 'dist', 'main.js'),
    },
    edits: createProductionEdits(paths.recordingsRoot),
  });
}

/** Real adapters behind every port: the only place they are put together. */
export function createProductionDeps(
  options: ProductionOptions,
): AppServicesDeps {
  const { paths } = options;
  const repository = createFileSystemRecordingRepository({
    root: paths.recordingsRoot,
  });
  const clock = createPerformanceClock();
  const installation = createPatchrightBrowserInstallation({
    cliPath: paths.patchrightCliPath,
    nodePath: process.execPath,
  });
  return {
    ...createBrowserFeatures(paths, installation),
    library: createLibraryService({
      repository,
      renderScript: generateScript,
      now: () => new Date(),
    }),
    launcher:
      options.launcher ??
      createPatchrightBrowserLauncher({
        clock,
        inPageScriptPath: paths.inPageScriptPath,
      }),
    clock,
    now: () => new Date(),
    installation,
    platform: process.platform,
    isHeadless: options.isHeadless,
    replay: createReplayDeps(options, repository),
    certificates: createProductionCertificates(options),
    relaunchNotice: options.relaunchNotice ?? createRelaunchNotice(),
    serverTrust: options.serverTrust ?? createServerTrust(),
    mcp: createProductionMcpScreen(paths),
  };
}

export function createProductionServices(
  options: ProductionOptions,
): ComposedServices {
  return createAppServices(createProductionDeps(options));
}

/** Neither replay path loads the file in-process: the child has the legacy provider. */
function replayCertificates(deps: AppServicesDeps) {
  return createClientCertificateSource({
    vault: deps.certificates.vault,
    platform: deps.certificates.platform,
    vaultFolder: deps.certificates.vaultFolder,
    completeChains: deps.serverTrust.complete,
  });
}

/** The replay command over the same adapters, without the TUI services. */
export function createProductionReplayCommandServices(
  options: ProductionOptions,
): ReplayCommandServices {
  const deps = createProductionDeps(options);
  return createReplayCommandServices({
    library: deps.library,
    planner: deps.planner,
    installation: deps.installation,
    replay: deps.replay,
    certificates: replayCertificates(deps),
    now: () => deps.clock.now(),
  });
}

export interface ProductionRecorderTools {
  readonly tools: RecorderTools;
  readonly load: (slug: string) => Promise<Recording>;
  readonly today: () => string;
}

export function createProductionRecorderTools(
  options: ProductionOptions,
): ProductionRecorderTools {
  const deps = createProductionDeps(options);
  const launchDeps = {
    library: deps.library,
    planner: deps.planner,
    installation: deps.installation,
    replay: deps.replay,
    certificates: replayCertificates(deps),
  };
  const scriptFiles = createNodeScriptFiles(() => new Date());
  const tools = createMcpRecorderTools({
    library: deps.library,
    launch: (slug, launchOptions, signal) => {
      const spawner = abortableSpawner(deps.replay.spawner, signal);
      const replay = { ...deps.replay, spawner };
      return launchReplay({ ...launchDeps, replay }, slug, launchOptions);
    },
    inspect: (run, signal) => {
      const spawner = abortableSpawner(deps.replay.spawner, signal);
      const replay = { ...deps.replay, spawner };
      return launchInspection({ ...launchDeps, replay }, run, scriptFiles);
    },
    runLog: deps.replay.runLog,
    isHeadlessForced: options.isHeadless,
    now: () => new Date(),
    today: () => replayDay(deps.replay.parentEnv),
  });
  return {
    tools,
    load: (slug: string) => deps.library.load(slug),
    today: () => replayDay(deps.replay.parentEnv),
  };
}

/** The stdio MCP server over the same launch path as the TUI and the CLI. */
export function serveProductionMcp(
  options: ProductionOptions,
  io: Omit<McpServerDeps, 'appDataRoot' | 'tools' | 'editor' | 'now'>,
): Promise<number> {
  const { tools } = createProductionRecorderTools(options);
  const appDataRoot = options.paths.appDataRoot;
  const editor = createProductionMcpEditor(options.paths.recordingsRoot);
  return runMcpServer({
    ...io,
    appDataRoot,
    tools,
    editor,
    now: () => new Date(),
  });
}
